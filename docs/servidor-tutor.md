# Cómo conectar el tutor de conversación (parte H)

Se hace una sola vez. Necesitas 3 cuentas: **Claude (Anthropic)** para el tutor, **Cloudflare** (gratis) para el
servidor pequeño que guarda la clave, y **GitHub** (ya la tienes). La clave de Claude **nunca** va en el celular ni en
GitHub: solo en Cloudflare.

## 1. Claude (Anthropic): la clave del tutor
1. Entra a https://platform.claude.com (antes console.anthropic.com) y crea tu cuenta.
2. **Billing / Facturación**: compra crédito (el mínimo, unos 5 USD). **Apaga la recarga automática (auto-reload).**
   Así el gasto nunca pasa de lo que cargaste: es tu límite más seguro.
3. Si ves la opción **Limits / Límites de gasto**, pon un límite mensual de 10 USD.
4. **API Keys** → **Create Key** → nombre `oido-tutor` → copia la clave (empieza con `sk-ant-`). Se muestra una sola vez.
   **No la pegues en el chat.**

## 2. Cloudflare: el servidor (gratis, sin tarjeta)
1. Crea tu cuenta en https://dash.cloudflare.com/sign-up
2. En el menú, abre **Workers & Pages** (o **Compute → Workers**). Si te pide elegir un **subdominio** `workers.dev`, elige
   uno (por ejemplo `mi-tutor`).
3. Copia tu **Account ID** (aparece a la derecha en esa página, o en la dirección del navegador).
4. Crea un permiso para GitHub: ícono de tu perfil → **My Profile** → **API Tokens** → **Create Token** → plantilla
   **"Edit Cloudflare Workers"** → **Use template** → en *Account Resources* elige tu cuenta, en *Zone Resources* "All
   zones" → **Continue to summary** → **Create Token** → copia el token.

## 3. GitHub: dar esos dos datos a la publicación automática
1. Abre https://github.com/1karlamoyota-gif/oido-mandarin/settings/secrets/actions
2. **New repository secret** → Nombre `CLOUDFLARE_API_TOKEN` → Valor: el token del paso 2.4 → **Add secret**.
3. **New repository secret** → Nombre `CLOUDFLARE_ACCOUNT_ID` → Valor: el Account ID del paso 2.3 → **Add secret**.
4. Abre https://github.com/1karlamoyota-gif/oido-mandarin/actions/workflows/worker.yml → **Run workflow** → **Run
   workflow**. Espera el ✓ verde (1–2 minutos). Esto crea el servidor `oido-tutor` en tu Cloudflare.

## 4. Cloudflare: guardar la clave de Claude y tu código de acceso
1. En Cloudflare → **Workers & Pages** → **oido-tutor** → **Settings** → **Variables and Secrets** → **Add**.
2. Tipo **Secret**, nombre `ANTHROPIC_API_KEY`, valor: tu clave de Claude (paso 1.4) → **Deploy**.
3. **Add** otra vez: tipo **Secret**, nombre `ACCESS_CODE`, valor: un código que inventes (por ejemplo tres palabras y
   un número: `mango-lluvia-taipei-27`). Sirve para que solo tu celular pueda usar tu servidor. **Deploy**.
4. Copia la dirección del servidor: aparece arriba, algo como `https://oido-tutor.mi-tutor.workers.dev`.

## 5. En la app
**H. Conversar** → **Servidor y voz** → pega la dirección y el código → **Probar conexión** (debe decir ✓ Conectado)
→ **Guardar**.

## Límites de gasto (tres capas)
1. **Crédito prepagado sin recarga automática** en Claude: el máximo absoluto.
2. **Límite del servidor**: 0,60 USD por día y 8 USD por mes (se cambia en `wrangler.toml`). Al llegar, el tutor se
   pausa y la app te lo dice.
3. **Límite de cada conversación**: 30 turnos y respuestas cortas.

Costo esperado con Claude Sonnet 5.5, con una conversación de 10 minutos al día: unos 6 USD al mes en corrección estricta (la que viene activada) o unos 4,5 USD en corrección suave.

## Privacidad
- Tu voz la convierte en texto el navegador (Chrome → Google, Safari → Apple).
- Claude recibe solo el texto, a través de tu servidor.
- La voz del tutor es una voz artificial de tu celular.
- Cuando quieras, puedes borrar la clave en Claude y en Cloudflare.
