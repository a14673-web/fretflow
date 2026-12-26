# FretFlow — guia de utilização

Este guia é para quem quer **usar** a aplicação, não para programar. Não precisas de saber nada de
informática além de usar um navegador.

---

## 1. O que é o FretFlow

Um espaço teu para aprender guitarra: a tua biblioteca de músicas, o que já sabes tocar, o que estás a
aprender, os teus treinos, os teus objetivos, os acordes com diagramas corretos e ferramentas de
estudo. Uma conta só — a tua. Não há rede social, nem subscrições, nem publicidade.

---

## 2. Entrar pela primeira vez

1. Abre o endereço da aplicação (a ligação que recebeste).
2. No primeiro arranque aparece **«Criar a conta do proprietário»**: escolhe o teu nome, o email e uma
   palavra-passe com pelo menos 10 caracteres (letras e números).
3. A partir daí, a página de entrada é sempre a mesma. Só existe **uma conta** e não há registo
   público: ninguém pode criar outra conta na tua instalação.

> Faz este primeiro passo assim que possível. Enquanto a conta não existir, qualquer pessoa com acesso
> ao endereço pode criá-la.

**Esqueceste-te da palavra-passe?** Não há recuperação por email (não há serviço de email ligado).
Nesse caso é preciso repor a palavra-passe com acesso ao servidor — pede ajuda a quem te instalou a
aplicação.

---

## 3. Ao longo do dia

| Área | Para que serve |
| --- | --- |
| **Início** | Resumo real: minutos praticados, sequência de dias, músicas a aprender, sugestões do dia, atividade recente |
| **Explorar** | Ideias para adicionar à biblioteca (peças de domínio público e exercícios originais, com ligações para as partituras no IMSLP) |
| **A Minha Música** | A tua biblioteca: adicionar, editar, pesquisar, filtrar por estado, favoritos |
| **Progresso** | Gráficos de tempo por semana, evolução de estados, objetivos, competências |
| **Acordes** | 181 acordes com diagramas, notas, construção teórica e som |
| **Aprender** | Teoria e técnica em lições curtas, com exemplos no braço da guitarra |
| **Improvisar** | Laboratório: tonalidade, escala, progressão, andamento, escala no braço, base para tocar por cima |
| **Ferramentas** | Afinador, metrónomo, temporizador de estudo e reprodução de notas/escalas |
| **Definições** | Perfil, guitarra, aparência, privacidade, cópias de segurança, conta |

### Adicionar uma música

1. **A Minha Música → Adicionar música**.
2. Preenche o título e o artista (obrigatórios). O resto é opcional e podes deixar em branco — a
   aplicação **não inventa** acordes, tonalidades nem dificuldades.
3. Se marcares a dificuldade, fica registada como *a tua avaliação*; se usares sugestões do catálogo,
   aparecem identificadas como *estimativa*.

### Estados de uma música

- **Quero aprender** — está na lista de desejos.
- **Estou a aprender** — aparece no painel inicial e nas sugestões de prática.
- **Já sei tocar** — dominada.
- **Pausada** — parada por agora.

Cada mudança fica registada no histórico (data e motivo), e a página da música permite marcar o estado
de cada parte: intro, verso, refrão, ponte, riff, solo, outro.

### Registar um treino

**Progresso → Registar sessão** (ou o botão do painel): duração, foco, músicas, técnicas e como correu.
Os minutos somam ao tempo total, ao tempo de cada música e aos objetivos por minutos.

---

## 4. Onde ficam os meus dados

- Numa **base de dados PostgreSQL** no servidor onde a aplicação está instalada — não no navegador.
  Por isso, fechar o separador, desligar o telefone ou entrar noutro dispositivo não apaga nada.
- Cada pedido é filtrado na própria base de dados: as linhas estão associadas ao teu utilizador e a
  base de dados recusa devolver as de outro (Row Level Security).
- A palavra-passe nunca é guardada: guarda-se apenas um código irreversível (bcrypt) que serve para
  confirmar a entrada.
- O botão «Guardado» só aparece **depois** de o servidor confirmar a gravação. Se a rede falhar, vês um
  aviso e a alteração não é dada como feita.

---

## 5. Cópias de segurança (faz isto)

**Definições → Cópias de segurança.**

- **Exportar JSON completo** — descarrega um ficheiro com tudo (perfil, guitarra, músicas, secções,
  histórico, sessões, objetivos, competências, estados de acordes). Podes incluir também os ficheiros
  (PDF/MIDI/tablaturas), o que torna o ficheiro maior.
- **Importar / restaurar** — escolhes o ficheiro e vês uma **pré-visualização** antes de decidir:
  - **Juntar (sem duplicar)** — mantém o que tens e acrescenta só o que falta.
  - **Substituir tudo** — apaga o que existe; exige uma confirmação explícita com caixa de seleção.
- **Histórico de cópias** — lista as exportações e importações com data e tamanho.

Sugestão: exporta uma vez por semana e guarda o ficheiro no computador ou na nuvem pessoal.

---

## 6. Instalar no telemóvel Android (funciona como aplicação)

1. Abre a aplicação no **Chrome** do Android.
2. Menu de três pontos → **«Instalar aplicação»** (ou «Adicionar ao ecrã principal»).
3. Passa a abrir em ecrã inteiro, com ícone próprio e atalhos para Acordes, A Minha Música,
   Ferramentas e Progresso.

Notas honestas:
- A aplicação **abre** sem ligação (a estrutura fica guardada no telefone), mas **os teus dados vivem no
  servidor**: para ler ou gravar precisas de internet. Quando não há ligação, aparece um aviso claro
  («Servidor inacessível») com um botão para tentar de novo.
- Não existe modo de escrita sem rede: foi uma decisão deliberada para nunca perder nem duplicar dados.

---

## 7. O que está completo e o que é experimental

**Completo e testado**
- Conta única, entrada, perfil, guitarra, definições.
- Biblioteca de músicas com estados, secções, favoritos, notas, histórico.
- Sessões de prática, objetivos, competências (consultado / praticado / dominado), página de progresso
  com gráficos calculados a partir dos teus dados.
- Acordes com diagramas verificados nota a nota, alternativas, áudio, favoritos e «dominado».
- Teoria e técnica, ferramentas (afinador, metrónomo, temporizador, reprodução).
- Importação de MusicXML/MIDI/PDF, tablatura, editor e reprodução.
- Cópias de segurança com pré-visualização e modo «juntar».

**Experimental / limitado (dito com clareza)**
- **Afinador por microfone**: deteta a nota e a afinação em cents. Só funciona com uma nota de cada vez
  (monofónico); com acordes ou sons de fundo perde fiabilidade.
- **Reconhecimento de acordes pelo microfone**: *não implementado*. Seria preciso um modelo dedicado.
- **Partituras**: o desenho é de uma só voz (melodia/riff/exercício). Não substitui um programa de
  notação profissional para obras polifónicas.
- **MusicXML/MIDI**: notas, tablatura e afinação; repetições, ornamentos e múltiplas partes não são
  interpretados.
- **Professor**: funciona por regras musicais (12 tópicos adaptados ao teu nível e à tua biblioteca).
  Não é um modelo de linguagem ligado — se um dia for, será indicado aqui.
- **Base harmónica do laboratório de improvisação**: gerada graus da escala, material original; não
  reproduz gravações nem obras protegidas.

---

## 8. Atualizar sem perder dados

1. Faz uma exportação (secção 5).
2. Substitui-se o código da aplicação pela versão nova e reinicia-se o servidor.
3. A base de dados atualiza-se sozinha e **não apaga nada**; versões antigas de alterações não voltam a
   ser aplicadas.
4. Confirma que a aplicação abre e que as músicas estão lá. Se algo falhar, restaura o JSON em modo
   «Juntar».

---

## 9. Privacidade

- Sem analytics, sem publicidade, sem partilha com terceiros.
- O microfone só é pedido quando carregas em «Começar» no afinador, e o som é processado no teu
  dispositivo — não é enviado para lado nenhum.
- Em Definições podes desativar funcionalidades de microfone e consultar o estado do servidor.
- O site pede aos motores de busca para não o indexar.

---

## 10. Perguntas frequentes

**Posso usar em dois telefones?** Sim, com a mesma conta e ligação. Os dados são os mesmos.

**Apaguei uma música sem querer.** Vê o histórico de cópias: se tiveres um JSON recente, importa-o em
modo «Juntar». Não há lixeira nem desfazer — daí a importância das cópias.

**O «Guardado» não aparece.** Significa que o servidor não confirmou. Verifica a ligação; a alteração
não foi aceite e podes repetir.

**Porque não há mais músicas no catálogo?** Só entram obras de domínio público, licenciadas ou
adicionadas por ti — para respeitar direitos de autor. Podes adicionar qualquer música à tua
biblioteca manualmente.
