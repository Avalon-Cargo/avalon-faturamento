BEGIN;
CREATE SCHEMA IF NOT EXISTS avalon_hml;
REVOKE ALL ON SCHEMA avalon_hml FROM PUBLIC;
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'avalon_hml_app') THEN
    CREATE ROLE avalon_hml_app NOLOGIN;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS avalon_hml.membros (
  login text PRIMARY KEY CHECK (login IN ('anderson','fabricio','wagner')),
  auth_id uuid NOT NULL UNIQUE,
  nome text NOT NULL,
  email text NOT NULL UNIQUE,
  perfil text NOT NULL CHECK ((login='anderson' AND perfil='financeiro') OR (login IN ('fabricio','wagner') AND perfil='operacional'))
);
-- Uso administrativo. O aplicativo não pode escolher perfis nem substituir identidades.
CREATE OR REPLACE FUNCTION avalon_hml.vincular_equipe(anderson uuid, fabricio uuid, wagner uuid)
RETURNS void
LANGUAGE plpgsql SECURITY INVOKER SET search_path = pg_catalog AS $$
DECLARE
  pessoa record;
  endereco text;
BEGIN
  IF anderson IS NULL OR fabricio IS NULL OR wagner IS NULL OR
     anderson=fabricio OR anderson=wagner OR fabricio=wagner THEN
    RAISE EXCEPTION 'Informe três identidades distintas.';
  END IF;
  FOR pessoa IN
    SELECT * FROM (VALUES
      ('anderson',anderson,'Anderson','financeiro'),
      ('fabricio',fabricio,'Fabrício','operacional'),
      ('wagner',wagner,'Wagner','operacional')
    ) AS equipe(apelido,identidade,nome,perfil)
  LOOP
    SELECT u.email INTO endereco FROM auth.users u
      WHERE u.id=pessoa.identidade AND u.email_confirmed_at IS NOT NULL
        AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<=now());
    IF NULLIF(btrim(endereco),'') IS NULL THEN
      RAISE EXCEPTION 'Confira a conta ativa e o e-mail confirmado de % no Auth.',pessoa.apelido;
    END IF;
    INSERT INTO avalon_hml.membros(login,auth_id,nome,email,perfil)
      VALUES(pessoa.apelido,pessoa.identidade,pessoa.nome,endereco,pessoa.perfil)
      ON CONFLICT DO NOTHING;
    IF NOT EXISTS (SELECT FROM avalon_hml.membros m WHERE m.login=pessoa.apelido
      AND m.auth_id=pessoa.identidade AND m.email=endereco AND m.perfil=pessoa.perfil) THEN
      RAISE EXCEPTION 'Vínculo divergente para %. Revise as contas antes de continuar.',pessoa.apelido;
    END IF;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION avalon_hml.vincular_equipe(uuid,uuid,uuid) FROM PUBLIC,avalon_hml_app;
CREATE TABLE IF NOT EXISTS avalon_hml.sessoes (
  id text PRIMARY KEY, login text NOT NULL REFERENCES avalon_hml.membros ON DELETE CASCADE, contexto text NOT NULL, expira timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessoes_expiram ON avalon_hml.sessoes(expira);
CREATE TABLE IF NOT EXISTS avalon_hml.bases (
  id text PRIMARY KEY, titulo text NOT NULL, dados jsonb NOT NULL, versao integer NOT NULL DEFAULT 0, criada timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS avalon_hml.instalacao (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton), ativa text NOT NULL REFERENCES avalon_hml.bases
);
CREATE TABLE IF NOT EXISTS avalon_hml.valores (
  base text REFERENCES avalon_hml.bases, chave text, valor text NOT NULL, rev integer NOT NULL, PRIMARY KEY(base,chave)
);
CREATE TABLE IF NOT EXISTS avalon_hml.eventos (
  seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, base text NOT NULL REFERENCES avalon_hml.bases,
  evento text NOT NULL, viagem text NOT NULL, rev integer NOT NULL, dados jsonb NOT NULL,
  UNIQUE(base,evento), UNIQUE(base,viagem,rev)
);
CREATE INDEX IF NOT EXISTS eventos_ordem ON avalon_hml.eventos(base,seq);
CREATE TABLE IF NOT EXISTS avalon_hml.anexos (
  id uuid PRIMARY KEY, base text NOT NULL REFERENCES avalon_hml.bases, arquivo bytea NOT NULL
);
INSERT INTO avalon_hml.bases(id,titulo,dados) VALUES('exemplo','Demonstração','{"nome":"","linhas":[]}') ON CONFLICT DO NOTHING;
INSERT INTO avalon_hml.instalacao(ativa) VALUES('exemplo') ON CONFLICT DO NOTHING;

GRANT USAGE ON SCHEMA avalon_hml TO avalon_hml_app;
GRANT SELECT ON ALL TABLES IN SCHEMA avalon_hml TO avalon_hml_app;
GRANT INSERT,DELETE ON avalon_hml.sessoes TO avalon_hml_app;
GRANT INSERT,UPDATE ON avalon_hml.bases,avalon_hml.valores TO avalon_hml_app;
GRANT UPDATE ON avalon_hml.instalacao TO avalon_hml_app;
GRANT INSERT ON avalon_hml.eventos,avalon_hml.anexos TO avalon_hml_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA avalon_hml TO avalon_hml_app;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['membros','sessoes','bases','instalacao','valores','eventos','anexos'] LOOP
    EXECUTE format('ALTER TABLE avalon_hml.%I ENABLE ROW LEVEL SECURITY',t);
    IF NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='avalon_hml' AND tablename=t AND policyname='servidor_avalon') THEN
      EXECUTE format('CREATE POLICY servidor_avalon ON avalon_hml.%I TO avalon_hml_app USING (true) WITH CHECK (true)',t);
    END IF;
  END LOOP;
END $$;
COMMIT;
