# Câmera que conta repetições no openGym: design

11/12/2026 · João Pedro (pedido) e Claude (redação) · Status: rascunho para aprovação

Quando aprovado, este arquivo vai para o fork do openGym em `docs/superpowers/specs/2026-12-11-camera-reps-design.md`, onde o projeto já guarda os designs no mesmo formato.

## 1. Intenção e porquê

O João Pedro quer ver resultado mais rápido e melhor depois dos treinos (musculatura mais definida, perda de gordura). Ele já treina com o openGym, que tem ficha por dia, cargas pré-preenchidas, motor de progressão, detecção de recordes, modelo de recuperação e AI Coach. O que falta é a câmera: durante a série, o celular apoiado olha o movimento, conta as repetições, preenche a série sozinho e fala no máximo uma dica de forma por repetição.

A lógica do resultado: repetições bem feitas e registradas sem esforço alimentam a progressão que o openGym já tem. A câmera não substitui a progressão; ela melhora a qualidade e a constância do registro.

**Quem usa:** primeiro o João Pedro e a família, cada um com seu perfil num servidor openGym da família. Publicar na loja vem depois, só se funcionar bem.

## 2. Objetivos, não objetivos e antiobjetivos

**Objetivos (primeira versão)**
- Modo câmera dentro da tela de treino, para três exercícios: agachamento livre, flexão de braço e rosca direta.
- Contagem ao vivo das repetições, com esqueleto na tela e o número falado em voz.
- No máximo uma dica de forma por repetição, falada no fim dela, e só quando a leitura for confiável.
- Ao terminar, o número de repetições vai para o campo `r` da série, que a pessoa pode corrigir antes de marcar como feita.
- A qualidade de cada repetição (amplitude, checagens que falharam) fica guardada junto da série.
- Tudo funciona sem internet. Imagem e vídeo nunca saem do celular.

**Não objetivos agora**
- Alimentação, velocidade da barra, vídeo para compartilhar, resumo por LLM, painel para academia, cobrança.
- Publicar na App Store ou Play Store, ou propor a função ao projeto original (fica para depois, ver seção 8).
- Outros exercícios além dos três.

**Antiobjetivos (seria fracasso mesmo funcionando)**
- Dica errada dita com confiança. Na dúvida, o app fica calado.
- Deixar o registro normal mais lento: quem não usar a câmera não pode notar diferença.
- Espalhar mudanças pelo código do openGym a ponto de impedir puxar as atualizações do projeto original.
- Enviar imagem do corpo a qualquer servidor.

## 3. Restrições

- **Base:** fork de `github.com/DuarteSantos8/openGym` (AGPL-3.0-or-later), hoje na versão 1.4.6. Clone local em `/Users/johnny/workspace/code2change/openGym`, ainda sem fork nem commits do João.
- **Stack do openGym:** React 19 + Vite, apps Android e iOS com Capacitor 8 (WebView), api em Node (`node:http`) em Docker, estado do cliente num store Zustand sincronizado com o servidor. Alvo mínimo do iOS: 15.5.
- **Regras do projeto (CLAUDE.md e CONTRIBUTING.md):** arquivos novos em TypeScript estrito; lógica de domínio como função pura em `frontend/src/lib/` com teste ao lado; textos da interface passam pelos checadores de locales; nada de linter, seguir o estilo à mão.
- **Licença:** uso pela família não pede nada. Se a versão modificada for distribuída (loja) ou oferecida pela rede a outras pessoas, o código dela precisa ser publicado sob a AGPL.
- **Leitura de pose:** `@mediapipe/tasks-vision` (Pose Landmarker), versão 1.3.0 de 03/12/2026, rodando na WebView. Modelo e arquivos WASM vão junto do app, sem CDN, para funcionar offline.
- **Peças que o openGym já tem e que devem ser reaproveitadas:** câmera ao vivo por `getUserMedia` (`components/PhotoCamera.jsx`, `lib/camera-capture.js`, `lib/camera-frame.js`), permissão de câmera já declarada no Android e no iOS, voz do sistema por `speakNative` em `lib/rest-alert.js` com as preferências de `components/VoiceSettings.jsx`, e o tipo `SetRow` em `types/model.ts`, que aceita campos extras.

## 4. Abordagens consideradas

| Abordagem | Como | Ganha | Perde |
| --- | --- | --- | --- |
| **MediaPipe na WebView (escolhida)** | Pose Landmarker em JS/WASM dentro da tela do openGym | Tudo em TypeScript, um código só, funciona também no PWA, mais rápido de montar | Risco de fps baixo e aquecimento, sobretudo no iPhone; medido na fase 1 |
| ML Kit nativo via plugin Capacitor | Plugin (capawesome ou próprio) em Swift e Kotlin | Melhor desempenho e bateria | Código nativo nas duas plataformas, build mais lento; não confirmado se o plugin pronto faz stream ao vivo |
| App Flutter separado | O plano técnico original, mandando séries à API do openGym | Desempenho do ML Kit, plano já escrito | Família com dois apps, histórico e progressão duplicados |

**Escolha do João Pedro (11/12/2026):** MediaPipe na WebView. A leitura de pose fica atrás de uma interface própria; se a fase 1 mostrar menos de 20 fps estáveis num celular da família, troca-se a fonte para o nativo sem mexer nas regras.

O plano técnico anterior (`plano-tecnico.md`, Flutter + Supabase) fica substituído por este documento no que diz respeito à stack. As regras de exercício, os riscos e o método de teste continuam valendo.

## 5. Como funciona

**Fluxo da pessoa**
1. No treino, numa série de um dos três exercícios, toca em "Câmera".
2. Um guia pede a posição: celular de lado, corpo inteiro no quadro, luz suficiente. A contagem só começa quando o guia aprova.
3. Durante a série: imagem com esqueleto, contador grande e articulações em verde ou laranja. A voz fala o número de cada repetição e, no fim dela, no máximo uma dica.
4. Ao parar (botão ou alguns segundos parado), aparece o resumo: repetições, e quais tiveram problema. O número vai para a série, editável, e a pessoa marca como feita como hoje.

**Peças (proposta de organização)**
- `lib/pose/source.ts`: interface da fonte de pose (quadro de vídeo → 33 pontos com confiança e horário). Primeira implementação: MediaPipe.
- `lib/pose/filter.ts`: suavização (One Euro ou média móvel) e descarte de quadros com pontos importantes de baixa confiança.
- `lib/rep-rules/`: motor de regras puro. Uma configuração por exercício (ângulo-âncora, limiares com histerese, tempo mínimo, checagens), máquina de estados de repetição e avaliação das checagens com o pior valor da repetição. Sem React, sem câmera, com testes.
- Componente da tela de câmera em `components/` (arquivo próprio, sem crescer `sheets.jsx`).
- Um ponto pequeno de entrada em `views/Workout.jsx` (o botão), mostrado só para exercícios que têm regra.
- Uma chave em Configurações para ligar a função e um modo "gravar pontos" para montar o acervo de testes.

**Dados**
- Na série (`SetRow`), um campo extra opcional, por exemplo `cam: { v: <versão das regras>, reps: [{ ok, falhas, amplitude }] }`. Nada muda para séries sem câmera.
- Gravações de pontos para teste ficam em arquivo local (JSON por série), fora do estado sincronizado.

**Pontos de partida das regras** (não validados; vêm do plano técnico)

| Exercício | Câmera | Contagem | Checagens |
| --- | --- | --- | --- |
| Agachamento livre | De lado, altura do quadril | Joelho abaixo de 100°, conta ao voltar acima de 160° | Quadril na linha do joelho ou abaixo; tronco a menos de 45° da vertical; calcanhar não sobe |
| Flexão de braço | De lado, no chão, a 2–3 m | Cotovelo abaixo de 90°, conta acima de 155° | Ombro-quadril-tornozelo acima de 160°; amplitude completa |
| Rosca direta | De lado ou de frente | Cotovelo abaixo de 50°, conta acima de 150° | Braço parado (braço-tronco abaixo de 25°); tronco sem balanço; descida com tempo mínimo |

**Método de teste (do plano técnico, mantido)**
1. Acervo de vídeos curtos por exercício, certos e com cada erro comum (tronco caindo no agachamento, quadril cedendo na flexão, balanço do tronco e cotovelo saindo do lugar na rosca, amplitude curta em todos), em celulares, luzes e ângulos diferentes. Começar com uns 20 a 30 clipes por exercício.
2. Modo de gravação no app que salva os 33 pontos por quadro em JSON, com o rótulo de quantas repetições houve e quais estavam erradas.
3. Testes em Vitest reproduzem os JSON no motor de regras e comparam com os rótulos. Ajuste fino pode ser feito em Python fora do app.
4. "Contagem certa em ~95%": repetições contadas certo divididas pelas repetições rotuladas, por exercício, sem contar a mais nem a menos. Toda mudança de regra roda o acervo inteiro.

**Riscos (do plano técnico, mantidos)**
| Risco | Como reduzir |
| --- | --- |
| Ângulo da câmera: de lado não vê joelho para dentro nem rotação | Posição fixa por exercício checada pelo guia; só regras que a vista mede bem |
| Luz, roupa escura, pessoas ao fundo derrubam a confiança | Ignorar quadros ruins, pausar e avisar; acervo com essas condições |
| Desempenho e aquecimento (num relato, iPhone 12 caiu de 30 para 18 fps em 8 min) | Resolução baixa, modelo lite, câmera ligada só durante a série; medir na fase 1 |
| Dica errada com confiança | Uma dica por repetição, silêncio quando a leitura for duvidosa, dicas só depois de validadas |

**Quais exercícios recebem o botão (decisão do Claude):** só os exercícios do catálogo listados explicitamente na configuração de cada regra, começando pela variante mais comum de cada um (agachamento livre com barra, flexão de braço no chão, rosca direta com barra). Variantes (goblet, Smith, flexão inclinada, halteres) entram uma a uma, depois de gravadas e testadas. Nunca por semelhança de nome.

## 6. Fases

1. **Prova técnica.** Fork, câmera ao vivo com MediaPipe, esqueleto na tela e gravador de pontos em JSON, atrás da chave de configuração. Medir fps, temperatura e bateria por 20 minutos nos celulares da família (Android e iPhone). Passa com pelo menos 20 fps estáveis; se não passar, avaliar a fonte nativa antes de seguir.
2. **Regras.** Gravar um acervo curto dos três exercícios (certos e com erros comuns) com a família, motor de regras com testes que reproduzem as gravações. Meta: contagem certa em ~95% das repetições. As dicas de forma só ficam ligadas depois de validadas (ver seção 8).
3. **Treino de verdade.** Guia de posição, voz, resultado indo para a série, uso pela família por algumas semanas.
4. **Depois.** Mais exercícios, loja ou contribuição ao projeto original.

## 7. Deixado para quem constrói

- Nomes de arquivos e a forma exata do campo extra na série.
- Filtro de suavização, resolução do vídeo e modelo do MediaPipe (lite, full ou heavy), decididos pelas medições da fase 1.
- Como empacotar modelo e WASM no build web e no mobile, e o ajuste da Content-Security-Policy do nginx se o WASM pedir.
- Textos em pt-BR e inglês e o que os checadores de locales exigirem para as outras línguas.
- Como medir fps e temperatura na fase 1.
- Conferir na fase 1 que o servidor guarda e devolve o campo extra da série sem mexer nele (decisão do Claude: verificar antes de gravar dados de câmera).
- Subir uma instância local do openGym por Docker no Mac do João para desenvolvimento (decisão do Claude: faz parte do plano).

## 8. Decisões do João Pedro (11/12/2026) e o que elas implicam

- **Celulares da família:** iPhone 16, iPhone 16 Pro Max e Poco X6 Pro. São aparelhos recentes e fortes, então o risco de fps cai bastante. A fase 1 mede nesses três.
- **Distribuição:** sem conta de desenvolvedor Apple; no Android, APK instalado direto.
  - Android: APK de debug ou release assinado pelo João, instalado direto no Poco.
  - iPhones (decisão do Claude): usar o openGym pelo Safari como PWA, servido pelo servidor da família. A abordagem escolhida (MediaPipe em JS) roda igual no navegador, então não depende de assinatura Apple. Como reserva para medir o app nativo, instalar pelo Xcode com o Apple ID gratuito (a instalação vale 7 dias). A conta de desenvolvedor (US$ 99/ano) só entra se for para a loja.
- **Servidor da família:** na VPS Oracle do João, com Docker. Precisa de HTTPS (câmera no navegador e passkeys exigem); o openGym documenta isso em `docs/SELF_HOSTING_HTTPS.md`. Perfis por convite (`INVITE_ONLY=1`). Subir esse servidor faz parte do plano.
- **Dicas de forma:** ainda sem educador físico parceiro; a validação vem depois. Até lá (decisão do Claude), a família usa só a contagem; as dicas ficam atrás de uma chave "experimental", desligada por padrão, que só o João liga para testar.
- **Exercícios:** a família faz de tudo, inclusive esteira com e sem inclinação. A primeira versão continua com os três exercícios; esteira e outros cardios já são registrados por tempo e velocidade no openGym e não precisam da câmera. Os próximos exercícios com câmera entram pela lista do que a família mais faz, depois que os três baterem a meta.

## 9. Ainda em aberto (não bloqueia o plano)
- Loja ou contribuição ao projeto original: decidir só depois da fase 3.
- Parceria com educador físico para validar as dicas.
