# ADR-007 · Manter a sessão com JWT de acesso e refresh token em cookie httpOnly

- **Situação:** aceita
- **Data:** 2026-12-03
- **Decisores:** responsável pelo produto
- **Relacionadas:** SPEC-001, SPEC-008, ADR-006

## Contexto

Sem o Supabase Auth (ADR-006), a API NestJS passa a autenticar os usuários e a manter as sessões. O PDV fica aberto o expediente inteiro e não pode deslogar o operador no meio de uma venda, mas um token roubado não pode valer por muito tempo. Os usuários novos não recebem convite por e-mail: o administrador gera uma senha provisória na tela de usuários (SPEC-008).

## Decisão

- O login (`POST /auth/login`) devolve um **JWT de acesso** com validade de **15 minutos**. O frontend o guarda só em memória (nunca em `localStorage`) e o envia no cabeçalho `Authorization: Bearer`.
- O **refresh token** vale **7 dias** e fica num cookie `httpOnly`, `Secure`, `SameSite=Strict`, restrito ao caminho `/auth`. O banco guarda só o hash dele (`refresh_tokens`).
- Cada `POST /auth/refresh` troca o refresh token por um novo (**rotação**). Se um refresh token já trocado for enviado de novo, a API revoga todos os tokens daquela sessão. O logout revoga o token atual.
- O interceptor do Axios renova o token de acesso ao receber `401` e repete a chamada uma vez. Se a renovação falhar, leva ao login.
- As senhas são guardadas com hash adaptativo (argon2id). A **política de senha** exige no mínimo 8 caracteres, com letras maiúsculas, minúsculas e um caractere especial.
- A **senha provisória** é gerada pela API, já cumprindo a política, e exibida uma única vez ao administrador. O usuário é obrigado a trocá-la no primeiro login.

## Alternativas consideradas

- **Só token de acesso, de validade longa:** mais simples, mas um token roubado valeria por dias e não teria como ser revogado.
- **Sessão no servidor, com cookie de sessão em toda requisição:** revogação imediata, mas o cookie em toda chamada exige proteção contra CSRF em todos os endpoints, além de um armazenamento de sessões.
- **Tokens em `localStorage`:** ficam expostos a qualquer XSS.
- **Convite por e-mail:** exige um provedor de e-mail e um fluxo de link com prazo, desnecessários no MVP.

## Consequências

- **Ganhamos:** sessão longa para o operador, token de acesso curto e refresh token fora do alcance do JavaScript, revogável e com detecção de reuso.
- **Pagamos:** mais código próprio de autenticação (rotação, revogação, interceptor) e mais testes de segurança. Recarregar a página exige um `POST /auth/refresh` antes da primeira chamada.
- **Rever quando:** surgir login social, SSO ou app mobile; nesse caso, avaliar um provedor de identidade.
- **Regra no código:** módulo de autenticação da API; interceptor do Axios no frontend; SPEC-001 CA-8 a CA-10, CA-13 e CA-14; SPEC-008 CA-10 a CA-13.

---

Conferência antes de aceitar:

- [ ] O contexto se entende sem ter participado da conversa
- [ ] Há pelo menos uma alternativa real, com o motivo da recusa
- [ ] Há pelo menos uma consequência negativa
- [ ] A decisão diz onde é verificada (teste, lint, hook, AGENTS.md)
