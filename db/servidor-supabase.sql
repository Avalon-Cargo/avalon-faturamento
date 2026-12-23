CREATE INDEX IF NOT EXISTS sessoes_login ON avalon_hml.sessoes(login);
CREATE INDEX IF NOT EXISTS anexos_base ON avalon_hml.anexos(base);
CREATE INDEX IF NOT EXISTS instalacao_ativa ON avalon_hml.instalacao(ativa);

-- Somente na homologação da Avalon, com o Supabase Vault ativo.
DO $$
DECLARE segredo text;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='avalon_hml_runtime') THEN
    IF EXISTS (SELECT 1 FROM vault.secrets WHERE name='avalon_hml_runtime_password') THEN
      RAISE EXCEPTION 'O cofre já contém uma credencial. Revise o vínculo do servidor.';
    END IF;
    segredo := encode(extensions.gen_random_bytes(36),'hex');
    CREATE ROLE avalon_hml_runtime LOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 8;
    EXECUTE format('ALTER ROLE avalon_hml_runtime PASSWORD %L',segredo);
    PERFORM vault.create_secret(segredo,'avalon_hml_runtime_password','Login PostgreSQL do servidor restrito ao piloto da Avalon.');
  ELSIF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='avalon_hml_runtime' AND rolcanlogin AND NOT rolsuper
      AND NOT rolcreatedb AND NOT rolcreaterole AND NOT rolreplication AND NOT rolbypassrls)
      OR NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name='avalon_hml_runtime_password') THEN
    RAISE EXCEPTION 'Confira as permissões do login existente e seu vínculo no cofre.';
  END IF;
  GRANT avalon_hml_app TO avalon_hml_runtime;
END $$;
