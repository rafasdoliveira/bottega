-- SPEC-001: tenants, lojas, usuários, vínculos e refresh tokens, com RLS (ADR-007 e ADR-008).
-- Roda com o usuário administrador do banco, que fica dono das tabelas.

-- Papéis sem login. Quem conecta é um usuário com LOGIN membro de bottega_api (ver README).
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bottega_api') THEN
    CREATE ROLE bottega_api NOLOGIN;
  END IF;
  -- Dono das funções de login e refresh, que precisam achar a linha antes de saber o tenant
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'bottega_auth') THEN
    CREATE ROLE bottega_auth NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO bottega_api, bottega_auth;

-- Tenant da sessão; vazio ou ausente vira NULL, e a política não casa com linha nenhuma
CREATE FUNCTION app_tenant_id() RETURNS uuid
LANGUAGE sql STABLE
AS $$ SELECT nullif(current_setting('app.tenant_id', true), '')::uuid $$;

CREATE TABLE tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suspended', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  email text NOT NULL,
  password_hash text NOT NULL,
  must_change_password boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX users_email_key ON users (lower(email));

CREATE TABLE tenant_users (
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  -- Um usuário pertence a um único tenant no MVP (SPEC-001)
  user_id uuid NOT NULL UNIQUE REFERENCES users (id),
  role text NOT NULL CHECK (role IN ('admin', 'operator')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id)
);

CREATE TABLE store_users (
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  user_id uuid NOT NULL,
  PRIMARY KEY (store_id, user_id),
  FOREIGN KEY (tenant_id, store_id) REFERENCES stores (tenant_id, id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_users (tenant_id, user_id)
);

CREATE TABLE refresh_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  user_id uuid NOT NULL,
  session_id uuid NOT NULL,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_users (tenant_id, user_id)
);

CREATE INDEX refresh_tokens_session_idx ON refresh_tokens (session_id);

-- RLS: ENABLE e FORCE (a política vale até para o dono das tabelas)
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenants FORCE ROW LEVEL SECURITY;
ALTER TABLE stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE stores FORCE ROW LEVEL SECURITY;
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
ALTER TABLE tenant_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_users FORCE ROW LEVEL SECURITY;
ALTER TABLE store_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_users FORCE ROW LEVEL SECURITY;
ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE refresh_tokens FORCE ROW LEVEL SECURITY;

CREATE POLICY tenants_isolamento ON tenants TO bottega_api
  USING (id = app_tenant_id());
CREATE POLICY stores_isolamento ON stores TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
-- users não tem tenant_id: só aparece quem tem vínculo com o tenant da sessão
CREATE POLICY users_isolamento ON users TO bottega_api
  USING (EXISTS (
    SELECT FROM tenant_users tu WHERE tu.user_id = users.id AND tu.tenant_id = app_tenant_id()
  ));
CREATE POLICY tenant_users_isolamento ON tenant_users TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
CREATE POLICY store_users_isolamento ON store_users TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
CREATE POLICY refresh_tokens_isolamento ON refresh_tokens TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());

-- O papel das funções de autenticação lê sem tenant, mas só o que elas consultam
CREATE POLICY tenants_autenticacao ON tenants FOR SELECT TO bottega_auth USING (true);
CREATE POLICY users_autenticacao ON users FOR SELECT TO bottega_auth USING (true);
CREATE POLICY tenant_users_autenticacao ON tenant_users FOR SELECT TO bottega_auth USING (true);
CREATE POLICY refresh_tokens_autenticacao ON refresh_tokens FOR SELECT TO bottega_auth USING (true);

GRANT SELECT ON tenants, users, tenant_users, refresh_tokens TO bottega_auth;
-- Só o que a SPEC-001 usa; cada spec seguinte concede o que gravar
GRANT SELECT ON tenants, stores, tenant_users, store_users TO bottega_api;
-- O hash da senha fica de fora: só as funções de login o leem
GRANT SELECT (id, name, email, must_change_password, created_at) ON users TO bottega_api;
GRANT SELECT, INSERT ON refresh_tokens TO bottega_api;
GRANT UPDATE (used_at, revoked_at) ON refresh_tokens TO bottega_api;

-- Login: acha o usuário pelo e-mail antes de saber o tenant
CREATE FUNCTION auth_find_login(p_email text)
RETURNS TABLE (
  user_id uuid,
  password_hash text,
  tenant_id uuid,
  link_status text,
  tenant_status text
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT u.id, u.password_hash, tu.tenant_id, tu.status, t.status
  FROM users u
  JOIN tenant_users tu ON tu.user_id = u.id
  JOIN tenants t ON t.id = tu.tenant_id
  WHERE lower(u.email) = lower(p_email)
$$;

-- Refresh: acha o token pelo hash antes de saber o tenant
CREATE FUNCTION auth_find_refresh_token(p_token_hash text)
RETURNS TABLE (
  id uuid,
  tenant_id uuid,
  user_id uuid,
  session_id uuid,
  expires_at timestamptz,
  used_at timestamptz,
  revoked_at timestamptz
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT r.id, r.tenant_id, r.user_id, r.session_id, r.expires_at, r.used_at, r.revoked_at
  FROM refresh_tokens r
  WHERE r.token_hash = p_token_hash
$$;

ALTER FUNCTION auth_find_login(text) OWNER TO bottega_auth;
ALTER FUNCTION auth_find_refresh_token(text) OWNER TO bottega_auth;
REVOKE ALL ON FUNCTION auth_find_login(text), auth_find_refresh_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_find_login(text), auth_find_refresh_token(text) TO bottega_api;
