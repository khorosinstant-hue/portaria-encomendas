# Portaria — Controle de Encomendas

App de página única (HTML/CSS/JS) para a portaria registrar encomendas:
busca de morador por texto ou voz, foto do pacote, aviso por WhatsApp,
lista de pendentes com baixa, cadastro de moradores/porteiros e relatório
com exportação CSV. Backend no Supabase (Auth, Postgres e Storage).

## Arquivos

- `index.html` — telas e lógica principal.
- `correcoes.js` — correções carregadas depois do script principal
  (datas no fuso local, escape de HTML, pendentes sempre visíveis etc.).
- `seguranca.js` — login real via Supabase Auth, fotos em bucket privado
  com links temporários, aba Porteiros só para admin.
- `schema.sql` — estrutura e políticas de segurança (RLS) **recomendadas**
  do banco. É documentação: nada aqui é aplicado automaticamente.

## Como funciona o login

Cada porteiro é um usuário do Supabase Auth com e-mail fictício
`usuario@portaria.example.com`. A tabela `porteiros` liga o `user_id` do
Auth ao nome, turno, `ativo` e `admin`. Criar porteiro novo = criar o
usuário em Authentication no painel do Supabase e inserir a linha
correspondente em `porteiros`. Recuperação de senha é feita pelo admin
no painel (o e-mail é fictício).

## Segurança — checklist no painel do Supabase

A chave publicável no `index.html` é normal para Supabase, **desde que**:

1. RLS esteja **ativo** em `porteiros`, `apartamentos`, `moradores`,
   `entregas` e `fotos_entrega`, sem nenhuma política para `anon`
   (ver `schema.sql`).
2. Escrita em `porteiros` seja só para quem tem `admin = true`.
3. O bucket `fotos-encomendas` seja **privado**.
4. A coluna antiga `porteiros.senha` (texto puro, do login antigo) seja
   **apagada** — o app não a usa mais:
   `alter table public.porteiros drop column if exists senha;`

## Dados pessoais (LGPD)

O app guarda nome, WhatsApp, apartamento, observações e fotos de pacotes.
Definir com o condomínio: prazo de retenção das fotos (ex.: apagar 90 dias
após a entrega), quem pode exportar CSV e aviso aos moradores.
