-- SPEC-002: catálogo de produtos e categorias do tenant, e saldo, custo médio e estoque mínimo
-- por loja. Valores e quantidades como inteiros (ADR-009).

-- Busca de produto pelo nome sem diferenciar acentos (SPEC-002 CA-4)
CREATE EXTENSION IF NOT EXISTS unaccent;

CREATE TABLE categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id)
);

CREATE UNIQUE INDEX categories_nome_key ON categories (tenant_id, lower(name));

CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES tenants (id),
  category_id uuid,
  name text NOT NULL,
  sku text NOT NULL,
  barcode text,
  unit text NOT NULL CHECK (unit IN ('un', 'kg', 'L', 'm')),
  -- Centavos (ADR-009)
  sale_price bigint NOT NULL CHECK (sale_price >= 0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, id),
  FOREIGN KEY (tenant_id, category_id) REFERENCES categories (tenant_id, id)
);

CREATE UNIQUE INDEX products_sku_key ON products (tenant_id, lower(sku));
CREATE UNIQUE INDEX products_barcode_key ON products (tenant_id, barcode) WHERE barcode IS NOT NULL;

-- Último SKU gerado por tenant (P00001, P00002...); a linha é travada na geração
CREATE TABLE product_sku_sequences (
  tenant_id uuid PRIMARY KEY REFERENCES tenants (id),
  last_value integer NOT NULL
);

CREATE TABLE product_stocks (
  tenant_id uuid NOT NULL,
  store_id uuid NOT NULL,
  product_id uuid NOT NULL,
  -- Milésimos da unidade do produto (ADR-009)
  current_stock bigint NOT NULL DEFAULT 0,
  -- Centésimos de centavo (ADR-009)
  average_cost bigint NOT NULL DEFAULT 0,
  min_stock bigint NOT NULL DEFAULT 0 CHECK (min_stock >= 0),
  PRIMARY KEY (store_id, product_id),
  FOREIGN KEY (tenant_id, store_id) REFERENCES stores (tenant_id, id),
  FOREIGN KEY (tenant_id, product_id) REFERENCES products (tenant_id, id) ON DELETE CASCADE
);

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories FORCE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE products FORCE ROW LEVEL SECURITY;
ALTER TABLE product_sku_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_sku_sequences FORCE ROW LEVEL SECURITY;
ALTER TABLE product_stocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_stocks FORCE ROW LEVEL SECURITY;

CREATE POLICY categories_isolamento ON categories TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
CREATE POLICY products_isolamento ON products TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
CREATE POLICY product_sku_sequences_isolamento ON product_sku_sequences TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());
CREATE POLICY product_stocks_isolamento ON product_stocks TO bottega_api
  USING (tenant_id = app_tenant_id()) WITH CHECK (tenant_id = app_tenant_id());

GRANT SELECT, INSERT ON categories TO bottega_api;
GRANT UPDATE (name) ON categories TO bottega_api;
GRANT SELECT, INSERT, DELETE ON products TO bottega_api;
GRANT UPDATE (category_id, name, sku, barcode, unit, sale_price, status, updated_at)
  ON products TO bottega_api;
GRANT SELECT, INSERT ON product_sku_sequences TO bottega_api;
GRANT UPDATE (last_value) ON product_sku_sequences TO bottega_api;
-- Saldo e custo médio só mudam pelas entradas, ajustes e vendas (SPEC-003 e SPEC-004)
GRANT SELECT ON product_stocks TO bottega_api;
GRANT INSERT (tenant_id, store_id, product_id, min_stock) ON product_stocks TO bottega_api;
GRANT UPDATE (min_stock) ON product_stocks TO bottega_api;
