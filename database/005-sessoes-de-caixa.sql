-- SPEC-005: sessões de caixa por operador e loja e as movimentações de cada sessão, com
-- idempotência nas manuais (ADR-010). Valores em centavos (ADR-009).

CREATE TABLE cash_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  user_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
  opening_amount bigint NOT NULL CHECK (opening_amount >= 0),
  -- Preenchidos no fechamento: contado em dinheiro, esperado em dinheiro e a diferença
  counted_amount bigint CHECK (counted_amount >= 0),
  expected_amount bigint,
  difference bigint,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz,
  closed_by uuid,
  UNIQUE (tenant_id, id),
  CHECK (
    (status = 'open') = (closed_at IS NULL)
    AND (status = 'open') = (closed_by IS NULL)
    AND (status = 'open') = (counted_amount IS NULL)
  ),
  FOREIGN KEY (tenant_id, store_id) REFERENCES stores (tenant_id, id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_users (tenant_id, user_id),
  FOREIGN KEY (tenant_id, closed_by) REFERENCES tenant_users (tenant_id, user_id)
);

-- No máximo uma sessão aberta por operador e loja (SPEC-005 CA-2), também em aberturas simultâneas
CREATE UNIQUE INDEX cash_sessions_uma_aberta_key ON cash_sessions (store_id, user_id)
  WHERE status = 'open';
CREATE INDEX cash_sessions_loja_idx ON cash_sessions (store_id, opened_at);

CREATE TABLE cash_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  cash_session_id uuid NOT NULL,
  user_id uuid NOT NULL,
  -- entry e withdrawal são manuais; sale (SPEC-004) e refund (SPEC-006) vêm das vendas, em dinheiro
  type text NOT NULL CHECK (type IN ('entry', 'withdrawal', 'sale', 'refund')),
  amount bigint NOT NULL CHECK (amount > 0),
  description text,
  idempotency_key uuid,
  -- sha256 do corpo: mesma chave com outro corpo é recusada (ADR-010)
  request_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (type NOT IN ('entry', 'withdrawal') OR description IS NOT NULL),
  FOREIGN KEY (tenant_id, cash_session_id) REFERENCES cash_sessions (tenant_id, id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_users (tenant_id, user_id)
);

CREATE UNIQUE INDEX cash_movements_idempotency_key ON cash_movements (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX cash_movements_sessao_idx ON cash_movements (cash_session_id, created_at);

ALTER TABLE cash_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_sessions FORCE ROW LEVEL SECURITY;
ALTER TABLE cash_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_movements FORCE ROW LEVEL SECURITY;

CREATE POLICY cash_sessions_isolamento ON cash_sessions TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
CREATE POLICY cash_movements_isolamento ON cash_movements TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());

GRANT SELECT ON cash_sessions TO bottega_api;
GRANT INSERT (tenant_id, store_id, user_id, opening_amount) ON cash_sessions TO bottega_api;
-- Só o fechamento altera a sessão; depois dele, o trigger abaixo recusa mudanças (CA-10)
GRANT UPDATE (status, counted_amount, expected_amount, difference, closed_at, closed_by)
  ON cash_sessions TO bottega_api;

-- Livro imutável: a API só lê e insere
GRANT SELECT, INSERT ON cash_movements TO bottega_api;

-- A sessão fechada não muda, e nenhuma movimentação entra nela (SPEC-005 CA-7 e CA-10), mesmo
-- que um repositório futuro esqueça o filtro de status: a regra fica também no banco
CREATE FUNCTION recusar_caixa_fechado() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'cash_sessions' THEN
    IF OLD.status = 'closed' THEN
      RAISE EXCEPTION 'Este caixa está fechado' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (
    SELECT 1 FROM cash_sessions WHERE id = NEW.cash_session_id AND status = 'closed'
  ) THEN
    RAISE EXCEPTION 'Este caixa está fechado' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER cash_sessions_fechada_imutavel BEFORE UPDATE ON cash_sessions
  FOR EACH ROW EXECUTE FUNCTION recusar_caixa_fechado();
CREATE TRIGGER cash_movements_so_em_caixa_aberto BEFORE INSERT ON cash_movements
  FOR EACH ROW EXECUTE FUNCTION recusar_caixa_fechado();
