# Alterações

## 2026-11-04

- Recuperação de senha por e-mail, com tela para definir e confirmar a nova senha.
- Links de cadastro, reenvio e recuperação solicitam retorno ao endereço público do aplicativo.
- Links expirados mostram orientação para solicitar um novo e-mail.

Configuração necessária no Supabase: em Authentication → URL Configuration, definir Site URL como `https://lkpb-pixel.github.io/redesigned-guide/` e incluir o mesmo endereço em Redirect URLs. O código não altera essa configuração do projeto.


## 2026-11-30 — Contas e planejamento mensal

- Contas fixas com recorrência, responsável, vencimento e pagamento. Geração ao abrir o mês, protegida por unicidade no banco.
- Pendências de meses anteriores continuam atrasadas, mantendo o vencimento original. Pagamento e desfazer pagamento atualizam o mesmo lançamento.
- Bancos, cartões e carteiras com titular individual ou compartilhado.
- Planejamento por mês, com parcelas, reserva e saldo previsto.
- Dados anteriores preservados; novas tabelas com RLS e sincronização Realtime.
- Validação: 26 testes automatizados, sintaxe JavaScript, testes transacionais com permissões reais no banco e interface em ambiente isolado.
