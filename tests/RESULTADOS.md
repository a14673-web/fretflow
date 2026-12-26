# Resultados dos testes

Execução de 2026-12-26 00:13 (Europe/Lisbon) sobre uma base de dados **criada de raiz**.

## 1. API + base de dados (`tests/api.test.mjs`)

```
✅ API responde /api/health com base de dados real — PostgreSQL 19.0
✅ Estado público não expõe dados pessoais
✅ Utilizador não autenticado não acede à biblioteca (401)
✅ Criação da conta do proprietário — owner+1798243831091@fretflow.local
✅ Não é possível criar uma segunda conta
✅ Guardar perfil
✅ Adicionar música — 46853c89-144d-479d-a65f-ecb7c323d6a9
✅ Duplicação exacta é impedida pela base de dados
✅ Alterar estado para "a aprender"
✅ Editar música
✅ Criar secção
✅ Marcar secção como dominada
✅ Criar objetivo
✅ Registar sessão de 25 minutos
✅ Objetivo de minutos progrediu automaticamente (25/100) — 25
✅ Estatísticas calculadas a partir de registos reais — 1500s, 1 músicas
✅ Histórico de estados registado
✅ Tempo praticado somado à música
✅ Biblioteca de acordes servida da base de dados — 181 acordes
✅ Estado de acorde (favorito/dominado) guardado
✅ Recomendações justificadas geradas — 14 sugestões
✅ Pedido sem token CSRF é recusado (403)
✅ Exportar cópia de segurança
✅ Cópia não contém palavras-passe nem tokens
✅ Eliminar música
✅ Música desapareceu da biblioteca
✅ Pré-visualização da importação
✅ Restaurar cópia (modo juntar) — 1 novas, 0 ignoradas
✅ Música restaurada com estado "a aprender"
✅ Importação repetida não duplica registos
✅ Dados confirmados directamente no PostgreSQL — Teste de persistência|learning
✅ Sessões confirmadas no PostgreSQL — 3 sessões
✅ Terminar sessão
✅ Após terminar sessão, biblioteca inacessível
✅ Voltar a entrar com as mesmas credenciais
✅ Biblioteca e estado preservados após novo login
✅ Palavra-passe errada recusada
✅ Todas as linhas pertencem ao proprietário

38/38 testes passaram.
```

## 2. Navegador real (`tests/ui_test.py`, Chromium/Playwright)

```
URL inicial: http://127.0.0.1:3000/
Título: FretFlow
Login pelo formulário: OK
/            → h1="Boa madrugada, Guitarrista"
/music       → h1="A Minha Música"
/chords      → h1="Acordes"
/chords/Am   → h1="Am"
/progress    → h1="Progresso"
/learn       → h1="Aprender"
/improvise   → h1="Improvisar"
/tools       → h1="Ferramentas"
/explore     → h1="Explorar"
/settings    → h1="Definições"
Música visível na lista após guardar: True
Música persistida após recarregar: True
Estado guardado após recarregar: learning
Página da música: http://127.0.0.1:3000/songs/724cf1b0-34d3-4ed5-b99b-e8a5e2119a25
móvel /          nav inferior visível: True
móvel /music     nav inferior visível: True
móvel /chords    nav inferior visível: True
móvel /tools     nav inferior visível: True

Erros de runtime: 0
Erros de consola: 0
```
