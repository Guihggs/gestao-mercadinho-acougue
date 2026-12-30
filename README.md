# Gestão de mercadinho e açougue

Aplicativo para celular que registra vendas, fiado, compras, estoque e livro caixa de uma loja de bairro, e o banco PostgreSQL por trás dele. Funciona sem internet e envia os dados quando o sinal volta.

É a versão pública de um sistema feito para uma loja real. **Todos os dados são fictícios**, gerados por [um script](src/exemplo.ts). Nomes, preços, quantidades e a marca que aparece nas telas foram inventados e não representam a loja.

| Início | Venda | Livro caixa | Estoque |
| --- | --- | --- | --- |
| ![Tela inicial com o total vendido no dia e o gráfico do mês](imagens/1-inicio.png) | ![Venda com um item por quilo e outro por unidade](imagens/2-venda.png) | ![Livro caixa do dia por forma de pagamento](imagens/3-caixa.png) | ![Lista de produtos com o estoque](imagens/4-estoque.png) |

## O que os dados respondem

- Quanto a loja vendeu e lucrou por dia, e como isso se compara com a semana anterior?
- Quais produtos sustentam a receita e quais têm a melhor margem?
- Para quantos dias o estoque dá, no ritmo atual de venda?
- Quem está devendo fiado, quanto e há quanto tempo?
- Quanto dinheiro entrou de fato, separado do que foi vendido fiado?

## Análises em SQL

As views estão em [`04_analises.sql`](supabase/migrations/04_analises.sql). Foram escritas para esta versão pública e não fazem parte do sistema original. Os resultados abaixo vêm dos dados fictícios: 120 dias, 2.176 vendas e 28 produtos.

| View | Para que serve | Recurso de SQL |
| --- | --- | --- |
| `v_vendas_por_dia` | Receita, lucro, ticket médio, média de 7 dias e semana anterior | `generate_series`, `lag`, janela móvel |
| `v_curva_abc` | Participação de cada produto na receita, com margem e classe | soma acumulada em janela |
| `v_estoque` | Quantidade, custo médio e valor em estoque | função de agregação própria |
| `v_reposicao` | Dias de estoque pelo ritmo das últimas quatro semanas | `cte`, `nullif` |
| `v_fiado_aberto` | Dívida em aberto por compra e faixa de atraso | janela por cliente |
| `v_caixa_por_dia` | Entradas, saídas e resultado acumulado | `union all`, janela sobre agregação |
| `v_itens_vendidos` | Um item por linha, com receita, custo e lucro | base das demais |

### Margem por categoria

```sql
select categoria, round(sum(receita)) as receita, round(100 * sum(lucro) / sum(receita), 1) as margem_pct
from v_curva_abc group by categoria order by receita desc;
```

| categoria | receita | margem_pct |
| --- | --- | --- |
| Carnes | 76925 | 36.7 |
| Mercearia | 28633 | 29.4 |
| Bebidas | 13143 | 35.8 |
| Frios e laticínios | 12271 | 28.9 |
| Hortifruti | 4058 | 47.5 |
| Higiene | 2863 | 31.3 |
| Limpeza | 2192 | 36.5 |

### Estoque mínimo fixo não basta

```sql
select nome, quantidade, estoque_minimo, venda_por_dia, dias_de_estoque, situacao
from v_reposicao order by dias_de_estoque limit 3;
```

| nome | quantidade | estoque_minimo | venda_por_dia | dias_de_estoque | situacao |
| --- | --- | --- | --- | --- | --- |
| Macarrão espaguete 500 g | 6.000 | 10.000 | 3.04 | 2.0 | repor |
| Detergente 500 ml | 6.000 | 12.000 | 2.32 | 2.6 | repor |
| Tomate | 5.864 | 5.000 | 2.02 | 2.9 | ok |

O tomate está acima do mínimo cadastrado, mas acaba em menos de três dias. O ritmo de venda mostra o que o limite fixo esconde.

### Fiado: qual compra ainda está em aberto

O cliente paga "por conta", sem dizer qual compra está quitando. A `v_fiado_aberto` abate os pagamentos da dívida mais antiga para a mais nova, com uma soma acumulada por cliente.

| faixa | compras | em_aberto |
| --- | --- | --- |
| 0 a 15 dias | 27 | 1779.42 |
| 16 a 30 dias | 19 | 1156.83 |
| mais de 30 dias | 14 | 519.09 |

## Modelo de dados

```mermaid
erDiagram
    produtos ||--o{ movimentos : "entra e sai"
    compras |o--o{ movimentos : "tem itens"
    vendas |o--o{ movimentos : "tem itens"
    vendas |o--o{ lancamentos : "paga com"
    clientes |o--o{ vendas : compra
    clientes |o--o{ lancamentos : "deve e paga"
```

Fora do diagrama: `loja` (dados do Pix), `membros` (quem tem acesso) e `convites`.

- **O estoque não é gravado.** Ele é recalculado a partir de `movimentos`, uma tabela em que linhas só são incluídas, nunca alteradas.
- **O custo fica guardado na venda.** Cada item vendido leva o custo médio daquele momento, então uma compra mais cara depois não muda o lucro passado.
- **Fiado não é dinheiro em caixa.** Ele aparece na venda e só entra no caixa como `recebimento`, quando o cliente paga.
- **Cancelar é marcar.** A venda cancelada sai do estoque, da dívida, do caixa e das análises, mas continua registrada.

## Uso sem internet

O aplicativo lê e grava no próprio celular (IndexedDB). Uma fila guarda o que falta enviar.

- **Sem duplicar:** o identificador nasce no celular, e reenviar o mesmo registro não cria outro.
- **Conflito entre celulares:** um gatilho no banco mantém a edição mais recente, mesmo que a antiga chegue depois.
- **Linha com defeito não trava a fila:** se o servidor recusa um lote, as linhas vão uma a uma e só a recusada fica parada.

## Segurança

As regras ficam no banco, com Row Level Security. Ter uma conta não basta: é preciso estar em `membros`, e a conta só é criada com convite de uso único, do qual o banco guarda apenas o hash. As views usam `security_invoker` e respeitam as mesmas regras.

## Como rodar

**Aplicativo**, com Node 22.18 ou mais novo. Sem configuração, ele abre com os dados fictícios e não envia nada para a internet.

```bash
npm install
npm run dev
npm test
```

Para ligar a um Supabase, defina `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`, aplique as migrações e publique a função `criar-conta`.

**Banco**, com PostgreSQL 15 ou mais novo (testado no 16) e um banco vazio:

```bash
createdb mercadinho
DATABASE_URL=postgresql://postgres@localhost:5432/mercadinho bash carregar.sh
```

O script cria o esquema, carrega [`dados/`](dados) e roda 23 verificações. No fim, compara estoque, custo médio, fiado, caixa, receita e lucro calculados pelo aplicativo (TypeScript) e pelo banco (SQL), que precisam bater.

## O que ficou diferente do sistema original

- Nome, logo, clientes, fornecedores e produtos são de exemplo.
- As análises em SQL e a comparação entre aplicativo e banco são novas.
- Sem servidor configurado, o aplicativo entra direto no modo de demonstração.

## Limites conhecidos

- Os recibos não têm valor fiscal, e o aplicativo não confirma se o Pix caiu.
- O banco não confere se os itens e os pagamentos somam o total da venda. Quem garante isso é o aplicativo.
- Todos os membros têm o mesmo acesso; não há perfis separados para dono e funcionário.
- Esta versão do banco foi testada em PostgreSQL comum, com uma imitação do login do Supabase.
- O lucro é bruto: receita menos custo da mercadoria, sem despesas da loja.

## Tecnologias

PostgreSQL, Supabase, TypeScript, React, Dexie (IndexedDB), Vite e Vitest.

## Autor

Guilherme Alves · [github.com/Guihggs](https://github.com/Guihggs)
