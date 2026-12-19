-- R80 · row-level security of public.images against the live schema. Runs inside one block that always
-- ends with an error carrying the results, so every test row is rolled back (safe on the owner's project).
do $$
declare
  A uuid := gen_random_uuid(); W uuid := gen_random_uuid(); G uuid := gen_random_uuid(); S uuid := gen_random_uuid();
  V uuid := gen_random_uuid(); n int; r text := '';
begin
  insert into public.vaults (id, owner, created_at) values (V, A, now() + interval '100 years'); -- never "the vault"
  insert into public.devices (id, vault_id, name, kind, role, public_key, approved_at) values (A, V, 'phone', 'phone', 'owner', 'pk', now());
  insert into public.devices (id, vault_id, name, kind, role, public_key, approved_at) values (W, V, 'web', 'web', 'member', 'pk', now());
  insert into public.devices (id, vault_id, name, kind, role, can_write, public_key, approved_at, expires_at) values (G, V, 'Claude', 'agent', 'agent', false, 'pk', now(), now() + interval '1 day');
  perform set_config('role', 'authenticated', true);

  perform set_config('request.jwt.claims', json_build_object('sub', A, 'role', 'authenticated')::text, true);
  insert into public.images (vault_id, id, iv, ciphertext) values (V, 'img_test1', 'iv', 'LOCKED');
  r := r || 'PASS the phone uploads a picture' || chr(10);
  begin insert into public.images (vault_id, id, device, iv, ciphertext) values (V, 'img_test2', W::text, 'iv', 'x'); r := r || 'FAIL a device uploaded as another' || chr(10); exception when others then r := r || 'PASS a device cannot upload as another' || chr(10); end;
  begin update public.images set ciphertext = 'changed' where id = 'img_test1'; get diagnostics n = row_count; r := r || case when n = 0 then 'PASS a picture cannot be changed' else 'FAIL a picture was changed' end || chr(10); exception when others then r := r || 'PASS a picture cannot be changed' || chr(10); end;

  perform set_config('request.jwt.claims', json_build_object('sub', W, 'role', 'authenticated')::text, true);
  select count(*) into n from public.images where vault_id = V; r := r || case when n = 1 then 'PASS the computer reads it' else 'FAIL the computer cannot read it' end || chr(10);

  perform set_config('request.jwt.claims', json_build_object('sub', G, 'role', 'authenticated')::text, true);
  select count(*) into n from public.images where vault_id = V; r := r || case when n = 1 then 'PASS the read-only agent reads it' else 'FAIL the agent cannot read' end || chr(10);
  begin insert into public.images (vault_id, id, iv, ciphertext) values (V, 'img_agent', 'iv', 'x'); r := r || 'FAIL the read-only agent uploaded' || chr(10); exception when others then r := r || 'PASS the read-only agent cannot upload' || chr(10); end;
  delete from public.images where vault_id = V; get diagnostics n = row_count; r := r || case when n = 0 then 'PASS the agent cannot delete' else 'FAIL the agent deleted' end || chr(10);

  perform set_config('request.jwt.claims', json_build_object('sub', S, 'role', 'authenticated')::text, true);
  select count(*) into n from public.images where vault_id = V; r := r || case when n = 0 then 'PASS a stranger sees nothing' else 'FAIL a stranger sees pictures' end || chr(10);
  begin insert into public.images (vault_id, id, iv, ciphertext) values (V, 'img_evil', 'iv', 'x'); r := r || 'FAIL a stranger uploaded' || chr(10); exception when others then r := r || 'PASS a stranger cannot upload' || chr(10); end;

  perform set_config('request.jwt.claims', json_build_object('sub', W, 'role', 'authenticated')::text, true);
  delete from public.images where vault_id = V; get diagnostics n = row_count; r := r || case when n = 1 then 'PASS the owner''s computer may delete' else 'FAIL the owner''s computer could not delete' end || chr(10);

  perform set_config('role', 'anon', true);
  begin select count(*) into n from public.images; r := r || 'FAIL the public key alone can query pictures' || chr(10); exception when others then r := r || 'PASS without signing in, nothing is reachable' || chr(10); end;
  raise exception 'RESULTS%', chr(10) || r; -- rolls every test row back
end $$;
