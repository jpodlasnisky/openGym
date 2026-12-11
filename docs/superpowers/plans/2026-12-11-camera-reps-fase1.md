# Câmera que conta repetições, fase 1 (prova técnica): plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: use superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans para executar este plano tarefa a tarefa. Os passos usam caixas (`- [ ]`) para acompanhamento.

**Objetivo:** uma tela experimental no fork do openGym que abre a câmera, roda o MediaPipe Pose Landmarker ao vivo, desenha o esqueleto, mede fps e grava os pontos em JSON, para medir por 20 minutos nos celulares da família.

**Arquitetura:** a leitura de pose fica atrás da interface `PoseSource` (`lib/pose/`), com a implementação MediaPipe em JS/WASM na própria WebView ou no navegador. Medição e gravação são funções puras com testes. A tela "Laboratório de pose" fica atrás de um módulo novo, `camreps`, desligado por padrão, e é aberta por Estatísticas → Ferramentas. Nenhuma regra de repetição nesta fase.

**Stack:** React 19 + Vite, TypeScript estrito para arquivos novos, Vitest + happy-dom, Capacitor 8, `@mediapipe/tasks-vision` 1.3.0, Docker na VPS Oracle.

**Spec:** `docs/superpowers/specs/2026-12-11-camera-reps-design.md` (hoje em `/mnt/project-files/design/2026-12-11-camera-reps-design.md`; a tarefa 1 copia para o fork).

## Restrições globais

- Repositório: fork de `github.com/DuarteSantos8/openGym` (AGPL-3.0-or-later), branch `feat/camera-reps`, a partir da tag/commit `97f0c9192` (v1.4.6).
- Arquivos novos em `.ts`/`.tsx`, imports com a extensão real (`./x.ts`), sintaxe apagável apenas (`docs/dev/TYPESCRIPT.md`). Sem linter: seguir o estilo do arquivo vizinho.
- Lógica em `frontend/src/lib/` é pura e tem `*.test.ts` ao lado (CONTRIBUTING.md).
- Todo texto de interface passa por `t('English key')`. Cada chave nova entra em todos os arquivos de `frontend/src/locales/`: tradução em `pt-BR.js` e `pt.js`, o texto em inglês nos demais. `node scripts/check-locales.mjs` e `node scripts/check-source-strings.mjs --strict` precisam passar.
- Imagem e vídeo nunca saem do aparelho. Modelo e WASM servidos pelo próprio app (nada de CDN), para funcionar offline.
- Mudanças em arquivos existentes do openGym ficam no mínimo (antiobjetivo: não impedir puxar atualizações do original).
- Node 22 (o mesmo do CI). Testes: `cd frontend && npx vitest run <arquivo>`; suíte inteira só no fim.
- Critério de aprovação da fase: pelo menos 20 fps estáveis por 20 minutos em cada um dos três celulares (iPhone 16, iPhone 16 Pro Max, Poco X6 Pro).

## Foco de revisão

1. Permissão da câmera negada ou câmera indisponível: a tela explica e oferece voltar, sem travar (teste na tarefa 6).
2. Delegate GPU falhando na WebView ou no Safari: cai para CPU sozinho e mostra qual está em uso (teste na tarefa 4).
3. App vai para segundo plano ou a tela bloqueia no meio: câmera e detector param, a gravação até ali é mantida (teste na tarefa 6).
4. Sair da tela: todas as trilhas da câmera param e o detector é fechado, sem câmera "presa" ligada (teste na tarefa 6).
5. Sessão longa: a gravação tem teto de quadros e marca que foi cortada, em vez de crescer sem limite (teste na tarefa 3).

---

### Tarefa 1: Fork, ambiente local, dependência e arquivos do MediaPipe

**Arquivos:**
- Criar: `frontend/scripts/mediapipe-assets.mjs`
- Modificar: `frontend/package.json` (dependência e scripts), `.gitignore`, `web/Dockerfile:129` (CSP)
- Criar: `docs/superpowers/specs/2026-12-11-camera-reps-design.md` (cópia do design) e este plano em `docs/superpowers/plans/`

- [ ] **Passo 1:** o João Pedro faz o fork no GitHub (`DuarteSantos8/openGym` → conta dele). No Mac: `git remote rename origin upstream && git remote add origin git@github.com:jpodlasnisky/openGym.git && git checkout -b feat/camera-reps`.
- [ ] **Passo 2:** `cd frontend && npm install && npm install @mediapipe/tasks-vision@1.3.0 --save-exact`.
- [ ] **Passo 3:** escrever `scripts/mediapipe-assets.mjs`: copia `node_modules/@mediapipe/tasks-vision/wasm/*` para `public/mediapipe/wasm/` e baixa, se faltarem, `pose_landmarker_lite.task` e `pose_landmarker_full.task` de `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_<lite|full>/float16/latest/pose_landmarker_<lite|full>.task` para `public/mediapipe/models/`. Com `--check`, sai com código 1 se algum arquivo faltar. Adicionar `"predev"` e `"prebuild"` rodando o script, e `public/mediapipe/` ao `.gitignore`.
- [ ] **Passo 4:** em `web/Dockerfile:129`, acrescentar `'wasm-unsafe-eval'` ao `script-src` da CSP (o WASM do MediaPipe é bloqueado sem isso).
- [ ] **Passo 5:** verificar. `npm run build` termina e `ls dist/mediapipe/wasm dist/mediapipe/models` lista os `.wasm`, `.js` e os dois `.task`. `node scripts/mediapipe-assets.mjs --check` sai com 0.
- [ ] **Passo 6:** subir o stack local (`cp .env.example .env && docker compose up -d --build` na raiz) e abrir `http://localhost:8080`. O app abre como antes.
- [ ] **Passo 7:** commit `chore: add MediaPipe pose assets and allow WASM in the CSP`.

### Tarefa 2: Módulo `camreps`, desligado por padrão

**Arquivos:**
- Modificar: `frontend/src/lib/modules.js` (lista `MODULES` e `isOn`), todos os `frontend/src/locales/*.js`
- Teste: `frontend/src/lib/modules.camreps.test.js`

**Interfaces:**
- Produz: `isOn(S, 'camreps')`, falso enquanto `S.modules.camreps` não for `true`.

- [ ] **Passo 1: testes que falham**

```js
it('camreps is off for a profile that never chose', () => { expect(isOn({}, 'camreps')).toBe(false) })
it('camreps follows an explicit choice', () => { expect(isOn({ modules: { camreps: true } }, 'camreps')).toBe(true) })
it('other unknown ids stay on', () => { expect(isOn({}, 'future-thing')).toBe(true) })
it('the Everything preset leaves camreps out', () => { expect(PRESET.all.on).not.toContain('camreps') })
```

- [ ] **Passo 2:** rodar `npx vitest run src/lib/modules.camreps.test.js`; esperado FALHA.
- [ ] **Passo 3:** acrescentar a `MODULES` `{ id: 'camreps', group: 'training', icon: 'camera', tint: 'var(--green)', title: 'Camera rep counter (experimental)', desc: 'Point the phone at a set and watch the camera read your movement.' }`; em `isOn`, `if (id === 'camreps') return false` quando não há escolha explícita; tirar `camreps` de `PRESETS.all.on` (que hoje é `MODULE_IDS`). Chaves de locale: pt-BR "Contador de repetições pela câmera (experimental)" e "Aponte o celular para a série e veja a câmera ler seu movimento.".
- [ ] **Passo 4:** rodar o teste, os testes existentes de `modules` e os dois checadores de locale; esperado PASSA.
- [ ] **Passo 5:** commit `feat: camreps module, off by default`.

### Tarefa 3: Tipos, pontos do corpo, medição e gravação (puros)

**Arquivos:**
- Criar: `frontend/src/lib/pose/types.ts`, `landmarks.ts`, `perf.ts`, `recording.ts`
- Teste: `landmarks.test.ts`, `perf.test.ts`, `recording.test.ts` no mesmo diretório

**Interfaces (produz):**

```ts
// types.ts
export interface Landmark { x: number; y: number; z: number; v: number } // x,y normalizados 0..1; v = visibility
export interface PoseFrame { t: number; lm: Landmark[] | null }        // t em ms (relógio do vídeo); null = ninguém no quadro
export interface PoseSource {
  start(video: HTMLVideoElement): Promise<void>
  stop(): void
  onFrame(cb: (f: PoseFrame, inferMs: number) => void): () => void
  readonly info: { model: 'lite' | 'full'; delegate: 'GPU' | 'CPU' }
}
// landmarks.ts
export const LM: { readonly NOSE: 0; readonly L_SHOULDER: 11; readonly R_SHOULDER: 12; readonly L_ELBOW: 13; readonly R_ELBOW: 14; readonly L_WRIST: 15; readonly R_WRIST: 16; readonly L_HIP: 23; readonly R_HIP: 24; readonly L_KNEE: 25; readonly R_KNEE: 26; readonly L_ANKLE: 27; readonly R_ANKLE: 28; readonly L_HEEL: 29; readonly R_HEEL: 30; readonly L_FOOT: 31; readonly R_FOOT: 32 }
export const SKELETON: ReadonlyArray<readonly [number, number]>
export function toPoseFrame(result: { landmarks?: { x: number; y: number; z: number; visibility?: number }[][] }, t: number): PoseFrame
// perf.ts
export interface PerfSnapshot { fps: number; inferP50: number; inferP95: number; frames: number }
export interface PerfMinute { minute: number; fps: number; inferP50: number }
export function createPerfMeter(windowMs?: number): { tick(t: number, inferMs: number): void; snapshot(): PerfSnapshot; minutes(): PerfMinute[] }
// recording.ts
export interface Recording { v: 1; exercise: string; device: string; model: 'lite' | 'full'; delegate: 'GPU' | 'CPU'; startedAt: number; truncated: boolean; frames: PoseFrame[]; perf: PerfMinute[] }
export const MAX_FRAMES: 54000 // 30 min a 30 fps
export function createRecorder(meta: Pick<Recording, 'exercise' | 'device' | 'model' | 'delegate'>, startedAt: number): { add(f: PoseFrame): void; finish(perf: PerfMinute[]): Recording }
export function recordingFileName(r: Recording): string
```

- [ ] **Passo 1: testes que falham**

```ts
it('SKELETON only joins the 33 MediaPipe points', () => { for (const [a, b] of SKELETON) { expect(a).toBeGreaterThanOrEqual(0); expect(b).toBeLessThan(33) } })
it('toPoseFrame keeps the first pose and maps visibility to v', () => { const f = toPoseFrame({ landmarks: [Array(33).fill({ x: .5, y: .5, z: 0, visibility: .9 })] }, 100); expect(f.lm).toHaveLength(33); expect(f.lm![0].v).toBe(.9); expect(f.t).toBe(100) })
it('toPoseFrame with no pose is lm null', () => { expect(toPoseFrame({ landmarks: [] }, 5).lm).toBeNull() })
it('perf: 30 ticks a second reads 30 fps', () => { const m = createPerfMeter(1000); for (let i = 0; i <= 60; i++) m.tick(i * 1000 / 30, 20); expect(m.snapshot().fps).toBeCloseTo(30, 0) })
it('perf: p95 of inference times', () => { const m = createPerfMeter(); for (let i = 0; i < 100; i++) m.tick(i * 33, i < 95 ? 10 : 80); expect(m.snapshot().inferP95).toBeGreaterThanOrEqual(10); expect(m.snapshot().inferP50).toBe(10) })
it('perf: one entry per full minute', () => { const m = createPerfMeter(); for (let i = 0; i < 30 * 125; i++) m.tick(i * 1000 / 30, 15); expect(m.minutes().map(x => x.minute)).toEqual([0, 1]) })
it('recording rounds coordinates to 4 decimals', () => { const r = createRecorder(meta, 0); r.add({ t: 1, lm: [{ x: .123456, y: 0, z: 0, v: 1 }] }); expect(r.finish([]).frames[0].lm![0].x).toBe(.1235) })
it('recording stops at MAX_FRAMES and says so', () => { const r = createRecorder(meta, 0); for (let i = 0; i < MAX_FRAMES + 5; i++) r.add({ t: i, lm: null }); const out = r.finish([]); expect(out.frames).toHaveLength(MAX_FRAMES); expect(out.truncated).toBe(true) })
it('file name carries exercise and start time', () => { expect(recordingFileName({ ...createRecorder(meta, 1765480000000).finish([]) })).toMatch(/^pose-squat-\d{8}-\d{6}\.json$/) })
```

(`meta = { exercise: 'squat', device: 'test', model: 'lite', delegate: 'GPU' }`.)

- [ ] **Passo 2:** rodar `npx vitest run src/lib/pose/`; esperado FALHA.
- [ ] **Passo 3:** implementar os quatro arquivos. `SKELETON` segue as conexões do corpo do MediaPipe (tronco, braços, pernas, pés; sem o rosto). `perf` usa uma janela deslizante de `windowMs` (padrão 1000) para fps e as últimas 300 medições para os percentis.
- [ ] **Passo 4:** rodar; esperado PASSA. `npm run typecheck` sem erros.
- [ ] **Passo 5:** commit `feat(pose): frame types, skeleton, perf meter and recorder`.

### Tarefa 4: Fonte de pose MediaPipe

**Arquivos:**
- Criar: `frontend/src/lib/pose/mediapipe-source.ts`
- Teste: `frontend/src/lib/pose/mediapipe-source.test.ts` (com `vi.mock('@mediapipe/tasks-vision')`)

**Interfaces:**
- Consome: `PoseSource`, `toPoseFrame` (tarefa 3).
- Produz: `createMediaPipeSource(opts: { model: 'lite' | 'full'; base?: string }): Promise<PoseSource>`; `base` é a base do app (padrão `import.meta.env.BASE_URL`).

- [ ] **Passo 1: testes que falham**

```ts
it('loads wasm and model from the app itself', async () => { await createMediaPipeSource({ model: 'lite', base: '/' }); expect(FilesetResolver.forVisionTasks).toHaveBeenCalledWith('/mediapipe/wasm'); expect(lastOptions().baseOptions.modelAssetPath).toBe('/mediapipe/models/pose_landmarker_lite.task') })
it('asks for one pose in VIDEO mode on the GPU first', async () => { await createMediaPipeSource({ model: 'full' }); expect(lastOptions()).toMatchObject({ runningMode: 'VIDEO', numPoses: 1, baseOptions: { delegate: 'GPU' } }) })
it('falls back to CPU when the GPU delegate fails', async () => { failNextCreate(); const s = await createMediaPipeSource({ model: 'lite' }); expect(s.info.delegate).toBe('CPU') })
it('stop() closes the landmarker and stops calling back', async () => { const s = await createMediaPipeSource({ model: 'lite' }); s.stop(); expect(landmarker.close).toHaveBeenCalled() })
```

- [ ] **Passo 2:** rodar; esperado FALHA.
- [ ] **Passo 3:** implementar. Laço por `video.requestVideoFrameCallback` quando existir, senão `requestAnimationFrame`; a cada quadro novo, `detectForVideo(video, now)`, medir o tempo da chamada e chamar os ouvintes com `toPoseFrame`. Nunca processar dois quadros ao mesmo tempo.
- [ ] **Passo 4:** rodar; esperado PASSA.
- [ ] **Passo 5:** commit `feat(pose): MediaPipe pose source with CPU fallback`.

### Tarefa 5: Desenho do esqueleto

**Arquivos:**
- Criar: `frontend/src/lib/pose/draw.ts`; teste `draw.test.ts`

**Interfaces:**
- Produz: `drawPose(ctx: CanvasRenderingContext2D, f: PoseFrame, box: { x: number; y: number; w: number; h: number }, minV?: number): void` (padrão `minV = 0.5`). Usa `containRect` de `lib/camera-frame.js` para o `box`.

- [ ] **Passo 1: testes que falham** (contexto falso que registra chamadas): `'draws one line per SKELETON edge when every point is visible'` espera `SKELETON.length` chamadas de `lineTo`; `'skips edges with a point under minV'` com o joelho esquerdo em `v: .2` espera menos linhas; `'draws nothing for lm null'` espera zero chamadas.
- [ ] **Passo 2:** rodar; FALHA. **Passo 3:** implementar (pontos escalados para `box`). **Passo 4:** rodar; PASSA.
- [ ] **Passo 5:** commit `feat(pose): skeleton drawing`.

### Tarefa 6: Tela "Laboratório de pose"

**Arquivos:**
- Criar: `frontend/src/views/PoseLab.tsx`, `frontend/src/views/PoseLab.css`; teste `PoseLab.test.tsx`
- Modificar: `frontend/src/App.jsx` (uma rota `/pose-lab` dentro de `isOn(S, 'camreps')`), `frontend/src/views/Stats.jsx:926` (uma linha "Laboratório de pose" ao lado de Ferramentas, só com o módulo ligado), locales

**Interfaces:**
- Consome: `createMediaPipeSource`, `createPerfMeter`, `createRecorder`, `recordingFileName`, `drawPose`; `containRect` (`lib/camera-frame.js`).

**Comportamento:**
- Pede a câmera com `getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false })`, com botão para trocar para a frontal. Mesmos estados de erro de `PhotoCamera.jsx` ('denied', 'unavailable').
- Seletores: exercício (`squat`, `pushup`, `curl`, só para rotular a gravação) e modelo (`lite`, `full`; trocar recria a fonte).
- Painel sobreposto: fps, inferência p50/p95, modelo, delegate, tempo decorrido.
- Botão Gravar/Parar. Ao parar, monta o `Recording` com `perf.minutes()` e salva: no app, `Filesystem.writeFile` em `Directory.Documents` e `Share.share` do arquivo; no navegador, download por link `blob:`.
- Mantém a tela acesa como o treino já faz.
- Em `visibilitychange` para oculto e ao desmontar: para as trilhas da câmera, chama `source.stop()`, e se estava gravando, encerra e guarda a gravação até ali.

- [ ] **Passo 1: testes que falham** (getUserMedia e `createMediaPipeSource` simulados, como em `PhotoCamera.test.jsx`):
  - `'shows the denied message when the camera is refused'` → texto de permissão negada visível, sem erro lançado.
  - `'shows fps and the delegate once frames arrive'` → após emitir quadros a 30/s, painel mostra `30` e `GPU`.
  - `'stops every camera track and the source on unmount'` → `track.stop` e `source.stop` chamados.
  - `'hiding the page stops the camera and keeps the recording'` → com gravação ligada, `visibilitychange` oculto chama `track.stop` e produz um `Recording` com os quadros já recebidos.
  - `'route is absent while camreps is off'` → com `S.modules` vazio, `/pose-lab` redireciona para `/home`.
- [ ] **Passo 2:** rodar; FALHA. **Passo 3:** implementar. **Passo 4:** rodar o teste, `npm run typecheck` e os checadores de locale; PASSA.
- [ ] **Passo 5:** teste manual no Mac: `npm run dev`, ligar o módulo em Configurações → Módulos, abrir Estatísticas → Laboratório de pose pela webcam, ver esqueleto e fps, gravar 10 s e abrir o JSON.
- [ ] **Passo 6:** commit `feat: pose lab screen behind the camreps module`.

### Tarefa 7: Servidor da família na VPS Oracle, com HTTPS

**Arquivos:** nenhum no repositório além de um `docs/superpowers/notes/family-server.md` curto com o que foi feito (sem segredos).

- [ ] **Passo 1:** na VPS (Docker instalado), clonar o fork na branch `feat/camera-reps` e `cp .env.example .env`. Ajustar `ORIGIN=https://<domínio>` e `INVITE_ONLY=1`.
- [ ] **Passo 2:** HTTPS seguindo `docs/SELF_HOSTING_HTTPS.md`. Decisão do Claude: Caddy na frente do container `web` se o domínio apontar direto para a VPS; Cloudflare Tunnel se o domínio estiver na Cloudflare (stack habitual da Code2Change). Liberar 80/443 na lista de segurança da Oracle só no caso do Caddy.
- [ ] **Passo 3:** `docker compose up -d --build` (o build usa o Dockerfile com a CSP nova da tarefa 1).
- [ ] **Passo 4:** criar o perfil do João primeiro, depois gerar convites no painel de admin para a família.
- [ ] **Passo 5: verificar:** `curl -sI https://<domínio>/ | grep -i content-security-policy` mostra `wasm-unsafe-eval`; no iPhone 16, Safari → domínio → entrar → Compartilhar → Adicionar à Tela de Início; abrir pelo ícone, ligar o módulo, abrir o Laboratório de pose e ver o esqueleto.

### Tarefa 8: APK para o Poco X6 Pro

**Arquivos:**
- Modificar: `frontend/android/app/build.gradle` (só `applicationIdSuffix ".family"` no build debug, para não brigar com o openGym oficial, se instalado).

- [ ] **Passo 1:** no Mac, Android Studio instalado (traz o JDK e o SDK). `cd frontend && npm run build:mobile`.
- [ ] **Passo 2:** `cd android && ./gradlew assembleDebug`. Esperado: `app/build/outputs/apk/debug/app-debug.apk`.
- [ ] **Passo 3:** instalar no Poco (`adb install -r` com depuração USB, ou mandar o APK e abrir). No primeiro uso, apontar o app para o servidor da família.
- [ ] **Passo 4: verificar:** Laboratório de pose abre com a câmera traseira e o painel mostra o delegate.
- [ ] **Passo 5:** commit `build(android): family debug id suffix`.

### Tarefa 9: Medição de 20 minutos e relatório

**Arquivos:**
- Criar: `docs/superpowers/notes/2026-12-camera-reps-phase1-results.md`

- [ ] **Passo 1:** em cada celular (iPhone 16 e 16 Pro Max pela PWA; Poco pelo APK), carregado acima de 80%, brilho fixo: uma sessão de 20 minutos gravando com o modelo `lite`, alguém fazendo séries de agachamento, flexão e rosca com pausas, celular de lado a 2–3 m. Repetir com o `full` se o `lite` passar com folga.
- [ ] **Passo 2:** anotar bateria antes e depois. No Poco, temperatura com `adb shell dumpsys battery | grep temperature` no início e no fim. No iPhone, anotar se o aparelho avisou aquecimento e a queda de fps por minuto.
- [ ] **Passo 3:** preencher o relatório com uma linha por celular e modelo: fps médio, fps do pior minuto, inferência p50/p95, delegate, bateria gasta, temperatura, observações. Anexar os JSON (fora do git se forem grandes).
- [ ] **Passo 4: veredito:** passa se o pior minuto ficar em 20 fps ou mais em todos os celulares com algum modelo. Se algum falhar, o relatório diz qual e o próximo passo é avaliar a fonte nativa (spec, seção 4) antes da fase 2.
- [ ] **Passo 5:** rodar a suíte inteira uma vez (`cd frontend && npm test && npm run typecheck`), commit do relatório e push da branch para o fork.
