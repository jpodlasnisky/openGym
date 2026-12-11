# Fase 1 da câmera: passo a passo do que fica com o João Pedro

Tarefas 7 (servidor da família na VPS Oracle) e 9 (medição de 20 minutos) do plano
`docs/superpowers/plans/2026-12-11-camera-reps-fase1.md`, mais a instalação do APK da tarefa 8.
Nada aqui foi feito na VPS ainda; não há segredos neste arquivo.

## Tarefa 7: servidor da família com HTTPS

A câmera no navegador e as passkeys só funcionam em HTTPS, por isso o domínio vem primeiro.

1. **Na VPS** (com Docker e Docker Compose):

   ```bash
   git clone -b feat/camera-reps https://github.com/jpodlasnisky/openGym.git
   cd openGym && cp .env.example .env
   ```

   No `.env`: `RP_ID=<domínio>` (só o nome, sem https), `ORIGIN=https://<domínio>`,
   `FIRST_USER_ADMIN=1`, `ALLOW_GUEST=0`. Deixe `INVITE_ONLY` de fora por enquanto.

2. **HTTPS**, escolha um caminho (`docs/SELF_HOSTING_HTTPS.md` tem o detalhe):
   - **Domínio na Cloudflare (recomendado, é o stack habitual):** Cloudflare Tunnel. No painel Zero
     Trust, crie um túnel, rode o `cloudflared` na VPS com o token que ele mostra, e aponte o
     hostname público para `http://localhost:8080`. Não abre porta nenhuma na Oracle.
   - **Domínio apontando direto para o IP da VPS:** Caddy na frente do container `web`
     (`reverse_proxy localhost:8080`), que tira o certificado sozinho. Libere 80 e 443 na lista de
     segurança da VCN na Oracle e no firewall da própria VPS (`iptables`/`firewalld`).

3. **Subir:** `docker compose up -d --build`. O build baixa os modelos do MediaPipe (uns 15 MB) do
   bucket do Google uma vez, então a VPS precisa de saída para a internet durante o build.

4. **Perfis:** abra `https://<domínio>`, crie o seu perfil (vira admin por causa do
   `FIRST_USER_ADMIN=1`). Depois ponha `INVITE_ONLY=1` no `.env`, `docker compose up -d`, e gere os
   convites da família em Configurações → Conta → Painel de admin.

5. **Conferir:**

   ```bash
   curl -sI https://<domínio>/ | grep -i content-security-policy   # tem que mostrar wasm-unsafe-eval
   curl -sI https://<domínio>/mediapipe/models/pose_landmarker_lite.task | head -1   # 200
   ```

   No iPhone: Safari → domínio → entrar → Compartilhar → Adicionar à Tela de Início. Abra pelo ícone,
   ligue Configurações → Módulos → "Contador de repetições pela câmera (experimental)", vá em
   Estatísticas → Laboratório de pose e confira o esqueleto e o painel (fps, GPU ou CPU).

## Tarefa 8: APK no Poco X6 Pro

O APK de debug foi construído no Mac (`frontend/android/app/build/outputs/apk/sideload/debug/app-sideload-debug.apk`).
O build de debug já tem id próprio (`.test` no fim), então convive com o openGym oficial.

1. No Poco: Configurações → Sobre o telefone → toque 7 vezes em "Versão do MIUI/HyperOS" → Opções do
   desenvolvedor → Depuração USB ligada (e "Instalar via USB").
2. Com o cabo no Mac: `adb install -r frontend/android/app/build/outputs/apk/sideload/debug/app-sideload-debug.apk`.
   Sem cabo: mande o APK para o celular e abra (permitir instalar de fonte desconhecida).
3. Primeiro uso: aponte o app para `https://<domínio>` (ou use sem servidor, que o laboratório
   funciona igual), ligue o módulo e abra o Laboratório de pose. Deve abrir a câmera traseira e
   mostrar o delegate no painel.

Para gerar de novo depois de mudanças: `cd frontend && LANG=en_US.UTF-8 npm run build:mobile && cd android && ./gradlew assembleSideloadDebug`
(o `LANG` evita um erro do CocoaPods com Ruby 4 na parte do iOS).

## Tarefa 9: medição de 20 minutos

Em cada celular (iPhone 16 e 16 Pro Max pela PWA, Poco pelo APK), bateria acima de 80%, brilho fixo:

1. Laboratório de pose, modelo **Leve**, exercício certo selecionado, celular de lado a 2 a 3 m.
2. Toque em **Gravar** e faça 20 minutos de séries (agachamento, flexão, rosca) com pausas. Não
   bloqueie a tela: se a tela apagar, a gravação para ali (de propósito).
3. Toque em **Parar**. No app o arquivo fica em Documentos/openGym/pose e abre o compartilhar; no
   Safari ele é baixado. O JSON traz, por minuto, fps e tempo de leitura (`perf`).
4. Anote bateria antes e depois. No Poco, temperatura no começo e no fim:
   `adb shell dumpsys battery | grep temperature` (em décimos de grau). No iPhone, anote se avisou
   aquecimento.
5. Se o Leve passar com folga, repita com o **Completo**.

Critério: passa se o pior minuto ficar em 20 fps ou mais em todos os celulares com algum modelo.
Se algum falhar, o próximo passo é avaliar a fonte nativa (spec, seção 4) antes da fase 2.

Para tirar o resumo de uma gravação no Mac:

```bash
node -e 'const r=require(process.argv[1]);const p=r.perf;console.log(r.model,r.delegate,"minutos:",p.length,"pior fps:",Math.min(...p.map(m=>m.fps)),"média:",(p.reduce((a,m)=>a+m.fps,0)/p.length).toFixed(1))' ./pose-squat-AAAAMMDD-HHMMSS.json
```

O relatório vai em `docs/superpowers/notes/2026-12-camera-reps-phase1-results.md`, uma linha por
celular e modelo: fps médio, fps do pior minuto, leitura p50/p95, delegate, bateria gasta,
temperatura, observações.
