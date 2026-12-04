-- SPEC-008: dados da loja, configurações operacionais e gestão de usuários pelo administrador.

ALTER TABLE stores
  ADD COLUMN cnpj text CHECK (cnpj ~ '^[0-9]{14}$'),
  ADD COLUMN address text,
  ADD COLUMN phone text;

CREATE TABLE store_settings (
  tenant_id uuid NOT NULL,
  store_id uuid PRIMARY KEY,
  require_open_cash_session boolean NOT NULL DEFAULT true,
  allow_negative_stock boolean NOT NULL DEFAULT false,
  operator_max_discount_percent integer NOT NULL DEFAULT 10
    CHECK (operator_max_discount_percent BETWEEN 0 AND 100),
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  FOREIGN KEY (tenant_id, store_id) REFERENCES stores (tenant_id, id)
);

-- Lojas que já existiam ganham as configurações padrão
INSERT INTO store_settings (tenant_id, store_id) SELECT tenant_id, id FROM stores;

ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_settings FORCE ROW LEVEL SECURITY;
CREATE POLICY store_settings_isolamento ON store_settings TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());

-- O usuário novo ainda não tem vínculo quando é gravado: a inclusão não passa pela política de
-- leitura, e o vínculo com o tenant da sessão vem logo depois, na mesma transação
CREATE POLICY users_cadastro ON users FOR INSERT TO bottega_api WITH CHECK (true);

GRANT INSERT ON stores, store_settings TO bottega_api;
GRANT UPDATE (name, cnpj, address, phone) ON stores TO bottega_api;
GRANT SELECT ON store_settings TO bottega_api;
GRANT UPDATE (
  require_open_cash_session,
  allow_negative_stock,
  operator_max_discount_percent,
  timezone
) ON store_settings TO bottega_api;
GRANT INSERT (id, name, email, password_hash, must_change_password) ON users TO bottega_api;
GRANT UPDATE (password_hash, must_change_password) ON users TO bottega_api;
GRANT INSERT ON tenant_users TO bottega_api;
GRANT UPDATE (role, status) ON tenant_users TO bottega_api;
GRANT INSERT, DELETE ON store_users TO bottega_api;

-- Troca de senha: confere a senha atual na transação da requisição, sem pedir outra conexão,
-- e só para usuário do tenant da transação
CREATE FUNCTION auth_password_hash(p_user_id uuid)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp
AS $$
  SELECT u.password_hash
  FROM users u
  JOIN tenant_users tu ON tu.user_id = u.id
  WHERE u.id = p_user_id AND tu.tenant_id = app_tenant_id()
$$;

ALTER FUNCTION auth_password_hash(uuid) OWNER TO bottega_auth;
REVOKE ALL ON FUNCTION auth_password_hash(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION auth_password_hash(uuid) TO bottega_api;
