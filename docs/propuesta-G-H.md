# Propuesta para las partes G (corrección de pronunciación) y H (conversación)

Estado: **esperando tu aprobación**. No se ha conectado ningún servicio de pago ni se ha creado ninguna clave.

Supuesto de uso: practicas todos los días. En G haces unas 60 grabaciones cortas (1.800 al mes, unas 1,5 horas
de audio). En H tienes 1 conversación de 10 minutos (unas 20 respuestas tuyas, unos 5 minutos de tu voz).

## G. ¿Qué servicio corrige la pronunciación del mandarín?

| Servicio | ¿Mandarín de Taiwán? | ¿Evalúa los TONOS? | Nivel de corrección | Precio para tu uso | Qué tan seguro es el dato |
| --- | --- | --- | --- | --- | --- |
| **Azure AI Speech** (Microsoft), evaluación de pronunciación | Sí: zh-CN y zh-TW aparecen en la lista de idiomas | **No encontré documentación de que evalúe el tono.** La parte de "prosodia" es solo para inglés (en-US) | Fonema, sílaba, palabra y frase (puntuación de exactitud, fluidez y completitud; marca sonidos omitidos o insertados) | Se cobra como voz a texto (~1 USD por hora de audio). Hay un nivel gratis de **5 horas al mes**; no está claro si la evaluación sale de esas horas | Precios y nivel gratis: páginas de precios de Microsoft vistas por un buscador, no pude abrirlas directamente |
| **SpeechSuper** | No dice nada sobre Taiwán ni caracteres tradicionales | **Sí**: su demo muestra una "puntuación de tono" para chino | Carácter, palabra, frase, párrafo | ~0,004 USD por palabra, ~0,006 por frase → ~7–11 USD al mes, pero hay un **mínimo de 20 USD al mes** | Precios de su página en RapidAPI y de terceros; el precio para tono es "a consultar" |
| **TonePerfect API** (empresa toneperfect.app; **no** es el Tone Perfect de Michigan State) | No lo dice | **Sí, según el vendedor**: inicial, final y tono por sílaba, teniendo en cuenta los cambios de tono | Sílaba | Desde **10 USD al mes** (2.500 créditos de hasta 15 s; te alcanza). 50 créditos gratis para probar | Solo lo dice el vendedor; un foro lo llama "experimental". No encontré evaluaciones independientes |
| iFlytek (ISE), Tencent (SOE) | No claro | No confirmado | Palabra / frase | No encontré precios internacionales | Pensados para el mercado de China |

**Lo que propongo:** antes de pagar nada, una **prueba gratis y objetiva**. Tomo grabaciones nativas de la app y le
pido al servicio que las evalúe como si fueran otra palabra. Por ejemplo, la grabación de *má* (2.º tono) enviada
como si fuera *mǎ* (3.º tono): un buen servicio tiene que decir "tono equivocado". Con unas 40 pruebas así sabremos
si de verdad detecta tus errores de tono. Se puede hacer con el nivel gratis de Azure y los 50 créditos gratis de
TonePerfect API. Solo usaré el que pase la prueba. Si ninguno detecta bien el tono, la app lo dirá y usará la curva
de tono de la parte E como guía, sin inventar puntajes.

Ojo: todos estos servicios están entrenados sobre todo con mandarín de China continental. Si dices una palabra
"a la taiwanesa" (por ejemplo 星期 xīngqí), puede que la marquen mal. La app lo avisará en esos casos.

## H. Conversación con un tutor

| Pieza | Servicio propuesto | Para tu uso | Costo estimado al mes |
| --- | --- | --- | --- |
| Tu voz → texto (zh-TW) | Azure, voz a texto zh-TW | ~2,5 horas | **0 USD** dentro de las 5 horas gratis (si G también usa Azure, se suman) |
| Tutor (cerebro) | API de Claude, modelo **Claude Opus 5.5** (4 USD por millón de tokens de entrada, 20 de salida, 0,20 si se repiten de la caché) | ~3 millones de tokens leídos (casi todos desde la caché) y ~0,3 millones escritos | **~8,5 USD** |
| Voz del tutor | Azure, voz neural de Taiwán (zh-TW-HsiaoChenNeural, HsiaoYuNeural o YunJheNeural), marcada en pantalla como **"voz artificial"**, con botón para apagarla y conversar solo con texto | ~45.000 caracteres | **0 USD** (500.000 caracteres gratis al mes; luego 15 USD por millón) |

Si quieres gastar menos en el tutor, es tu decisión: con **Claude Sonnet 5.5** serían ~4,5 USD al mes, y con
**Claude Haiku 5.5** menos de 1 USD (más barato, pero menos cuidadoso con las correcciones).

**Total estimado:** H ≈ 8,5 USD + G entre 0 y 20 USD según el servicio que pase la prueba. Propongo un **límite de
15 USD al mes** (ver abajo).

## Seguridad, límite de gasto y privacidad

- **Las claves nunca van en el celular.** Un servidor pequeño gratis (Cloudflare Workers, plan gratuito) guarda las
  claves como secretos y hace de intermediario.
- **Límite de gasto, en dos capas:**
  1. En el servidor: un tope diario (por ejemplo 0,50 USD al día) y mensual (15 USD); al llegar, G y H se apagan hasta
     el día o el mes siguiente, y la app te lo dice.
  2. En cada proveedor: límite mensual en la consola de Anthropic; en Azure, el nivel gratis (F0) no cobra: si se acaba,
     deja de funcionar hasta el mes siguiente; TonePerfect y SpeechSuper son planes prepagados.
- **Quién recibe tu voz:** el servicio de G que elijas (tus grabaciones) y el de voz a texto de H (Azure). Claude
  recibe solo el **texto** de lo que dijiste, no tu voz. Azure recibe el texto que dice el tutor.
- **Borrar:** tus grabaciones guardadas en el celular se borran con el botón de "Mis palabras y audios". Antes de
  conectar cada servicio te diré qué guarda y cuánto tiempo.

## Qué necesito de ti para seguir

1. ¿Sí a la prueba gratis de G (Azure gratis + TonePerfect API con sus créditos gratis)?
2. Modelo del tutor: Claude Opus 5.5 (~8,5 USD/mes), Sonnet 5.5 (~4,5) o Haiku 5.5 (<1).
3. Límite de gasto mensual (propuesta: 15 USD).

Cuando digas que sí, te explico paso a paso cómo crear cada cuenta y cada clave. Tú pegas las claves solo en la
configuración del servidor, nunca en el chat.
