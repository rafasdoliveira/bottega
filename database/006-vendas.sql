-- SPEC-004: vendas do PDV com itens e pagamentos, e o vínculo das baixas de estoque e do dinheiro
-- do caixa com a venda. Valores e quantidades como inteiros (ADR-009).

-- Contador das vendas da loja, travado na transação da venda: a recusa desfaz o número (CA-20)
ALTER TABLE stores ADD COLUMN last_sale_number integer NOT NULL DEFAULT 0;
GRANT UPDATE (last_sale_number) ON stores TO bottega_api;

CREATE TABLE sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  user_id uuid NOT NULL,
  -- Nula só na loja que não exige caixa aberto (CA-17)
  cash_session_id uuid,
  number integer NOT NULL CHECK (number > 0),
  -- Centavos; o desconto já convertido, mesmo quando informado em percentual
  subtotal bigint NOT NULL CHECK (subtotal >= 0),
  discount bigint NOT NULL CHECK (discount >= 0),
  total bigint NOT NULL CHECK (total >= 0),
  idempotency_key uuid NOT NULL,
  -- sha256 do corpo: mesma chave com outro corpo é recusada (ADR-010)
  request_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (total = subtotal - discount),
  UNIQUE (tenant_id, id),
  UNIQUE (store_id, number),
  FOREIGN KEY (tenant_id, store_id) REFERENCES stores (tenant_id, id),
  FOREIGN KEY (tenant_id, user_id) REFERENCES tenant_users (tenant_id, user_id),
  FOREIGN KEY (tenant_id, cash_session_id) REFERENCES cash_sessions (tenant_id, id)
);

CREATE UNIQUE INDEX sales_idempotency_key ON sales (tenant_id, idempotency_key);
CREATE INDEX sales_sessao_idx ON sales (cash_session_id);

CREATE TABLE sale_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  product_id uuid NOT NULL,
  -- Ordem do item no carrinho
  position integer NOT NULL,
  -- Cópias do cadastro no momento da venda (CA-9); a unidade dá sentido à quantidade
  name text NOT NULL,
  sku text NOT NULL,
  unit text NOT NULL CHECK (unit IN ('un', 'kg', 'L', 'm')),
  -- Milésimos da unidade
  quantity bigint NOT NULL CHECK (quantity > 0),
  -- Centavos por unidade
  unit_price bigint NOT NULL CHECK (unit_price >= 0),
  unit_cost bigint NOT NULL CHECK (unit_cost >= 0),
  subtotal bigint NOT NULL CHECK (subtotal >= 0),
  UNIQUE (sale_id, position),
  FOREIGN KEY (tenant_id, sale_id) REFERENCES sales (tenant_id, id),
  -- Sem cascata: produto vendido não é excluído, só inativado (SPEC-002 CA-5)
  CONSTRAINT sale_items_product_fkey
    FOREIGN KEY (tenant_id, product_id) REFERENCES products (tenant_id, id)
);

CREATE INDEX sale_items_produto_idx ON sale_items (product_id);

CREATE TABLE sale_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL,
  sale_id uuid NOT NULL,
  position integer NOT NULL,
  method text NOT NULL CHECK (method IN ('cash', 'pix', 'credit_card', 'debit_card')),
  -- Centavos aplicados à venda, sem o troco
  amount bigint NOT NULL CHECK (amount >= 0),
  -- Só no dinheiro
  received_amount bigint,
  change_amount bigint CHECK (change_amount >= 0),
  UNIQUE (sale_id, position),
  CHECK (
    (method = 'cash') = (received_amount IS NOT NULL)
    AND (method = 'cash') = (change_amount IS NOT NULL)
  ),
  CHECK (method <> 'cash' OR received_amount = amount + change_amount),
  FOREIGN KEY (tenant_id, sale_id) REFERENCES sales (tenant_id, id)
);

ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales FORCE ROW LEVEL SECURITY;
ALTER TABLE sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_items FORCE ROW LEVEL SECURITY;
ALTER TABLE sale_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_payments FORCE ROW LEVEL SECURITY;

CREATE POLICY sales_isolamento ON sales TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
CREATE POLICY sale_items_isolamento ON sale_items TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
CREATE POLICY sale_payments_isolamento ON sale_payments TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());

-- A venda registrada não muda: a API só lê e insere
GRANT SELECT, INSERT ON sales, sale_items, sale_payments TO bottega_api;

-- Baixa de estoque da venda: sem motivo e sempre negativa
ALTER TABLE stock_movements
  ADD COLUMN sale_id uuid,
  DROP CONSTRAINT stock_movements_type_check,
  -- O "motivo obrigatório fora da entrada" do script 004, que passa a valer só para o ajuste
  DROP CONSTRAINT stock_movements_check1,
  ADD CONSTRAINT stock_movements_type_check CHECK (type IN ('entry', 'adjustment', 'sale')),
  ADD CONSTRAINT stock_movements_motivo_check CHECK (type <> 'adjustment' OR reason IS NOT NULL),
  ADD CONSTRAINT stock_movements_venda_check
    CHECK ((type = 'sale') = (sale_id IS NOT NULL) AND (type <> 'sale' OR quantity < 0)),
  ADD FOREIGN KEY (tenant_id, sale_id) REFERENCES sales (tenant_id, id);

ALTER TABLE cash_movements
  ADD COLUMN sale_id uuid,
  ADD CONSTRAINT cash_movements_venda_check
    CHECK (sale_id IS NULL OR type IN ('sale', 'refund')),
  ADD FOREIGN KEY (tenant_id, sale_id) REFERENCES sales (tenant_id, id);
