-- SPEC-003: livro de movimentações de estoque por loja (entradas e ajustes), com idempotência
-- (ADR-010). Valores e quantidades como inteiros (ADR-009).

CREATE TABLE stock_movements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  product_id uuid NOT NULL,
  user_id uuid NOT NULL,
  type text NOT NULL CHECK (type IN ('entry', 'adjustment')),
  -- Milésimos da unidade do produto, com sinal: só o ajuste pode ser negativo
  quantity bigint NOT NULL CHECK (quantity <> 0),
  -- Centavos; só na entrada
  total_cost bigint CHECK (total_cost >= 0),
  stock_before bigint NOT NULL,
  stock_after bigint NOT NULL,
  -- Centésimos de centavo, depois da movimentação
  average_cost_after bigint NOT NULL,
  reason text,
  idempotency_key uuid,
  -- sha256 do corpo: mesma chave com outro corpo é recusada (ADR-010)
  request_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((type = 'entry') = (total_cost IS NOT NULL)),
  CHECK (type = 'entry' OR reason IS NOT NULL),
  FOREIGN KEY (tenant_id, store_id) REFERENCES stores (tenant_id, id),
  -- Sem cascata: produto com histórico não é excluído, só inativado
  CONSTRAINT stock_movements_product_fkey
    FOREIGN KEY (tenant_id, product_id) REFERENCES products (tenant_id, id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_users (tenant_id, user_id)
);

CREATE UNIQUE INDEX stock_movements_idempotency_key ON stock_movements (tenant_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX stock_movements_produto_idx ON stock_movements (store_id, product_id, created_at);

ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements FORCE ROW LEVEL SECURITY;

CREATE POLICY stock_movements_isolamento ON stock_movements TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());

-- Livro imutável: a API só lê e insere
GRANT SELECT, INSERT ON stock_movements TO bottega_api;

-- O saldo e o custo médio mudam só junto de uma movimentação (SPEC-003)
GRANT UPDATE (current_stock, average_cost) ON product_stocks TO bottega_api;
