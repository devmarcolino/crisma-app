# Serviço de convites e recuperação

Cloudflare Worker no plano gratuito, com D1 para tokens de uso único. O navegador recebe apenas o link. O banco guarda SHA-256 do token, e-mail, função, validade e estado; nunca guarda senha nem token puro.

## Configuração

1. Criar banco D1 `crisma-access` e copiar seu ID para `wrangler.toml`.
2. Aplicar as migrações com `wrangler d1 migrations apply crisma-access --remote`.
3. Criar conta de serviço exclusiva no projeto Google `crisma-sjc`, com `roles/firebaseauth.admin` e `roles/datastore.user`.
4. Gravar o JSON dessa conta como segredo `GOOGLE_SERVICE_ACCOUNT_JSON` usando `wrangler secret put`. Não salvar a chave no repositório.
5. Publicar com `wrangler deploy` e configurar o URL resultante em `VITE_ACCESS_API_URL` no app antes do build.

O Worker consulta o Firebase Auth para validar a sessão da coordenação e lê o perfil no Firestore. Convites duram 48 horas; recuperação dura 1 hora. O token é consumido antes da operação no Firebase, para impedir uso simultâneo. Se a operação externa falhar, a coordenação gera um novo link. Alterações de papel e desativação ficam serializadas no D1, impedindo duas remoções simultâneas do último coordenador.

## Verificação

`npm test` testa convite, recuperação e bloqueio de reutilização com dados fictícios. `wrangler d1 migrations apply crisma-access --local` valida o SQL. `wrangler dev` permite conferir `/health` e CORS localmente. Não usar dados reais nos testes.
