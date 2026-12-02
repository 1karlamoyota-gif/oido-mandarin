# Prueba de TonePerfect API (parte G) — 2 de diciembre de 2026

43 grabaciones nativas (voz de Chen Wang) enviadas como si fueran otra sílaba, con locale `zh-CN`
(script: `scripts/prueba_g.py`; respuestas completas en `toneperfect.json`).

| Casos | Resultado |
| --- | --- |
| 15 bien dichos (control) | **0 falsas alarmas** (15/15 "sin corrección") |
| 20 con el tono equivocado | **8 marcados como error** (40 %). Otros **6** quedaron como "incierto" y en esos el tono que "oyó" era el correcto. Juntos: 14/20 (70 %). **6 no se detectaron** |
| 8 con la inicial equivocada (con aire / sin aire) | **5 marcados** (62 %). No detectó: 冰 bīng ← pīng, 拔 bá ← pá, 菜 cài ← zài |

Errores de tono que NO detectó: 眼 yǎn ← yán, 水 shuǐ ← shuí, 糖 táng ← tǎng, 口 kǒu ← kóu, 牙 yá ← yǎ (los 5 son
confusiones entre 2.º y 3.er tono) y 飛 fēi ← fèi.

Conclusión: es prudente (no inventa errores), pero se le escapan bastantes errores de tono, sobre todo 2 ↔ 3. Si se usa,
la app solo debe decir "tono equivocado" cuando el servicio lo marca, "revisa este tono" cuando está "incierto", y
nunca "perfecto": siempre mostrar también la curva de tono (parte E).
