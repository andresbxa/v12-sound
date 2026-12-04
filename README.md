# Motor V12

Sonido de motor **sintetizado en tiempo real** — V12 atmosférico o Urus V8 biturbo (con silbido de turbo y válvula de descarga) — (Web Audio + AudioWorklet) para llevar en el móvil, pensado para un coche eléctrico/híbrido con CarPlay.

**App:** https://andresbxa.github.io/v12-sound/

## Uso en el coche (iPhone)
1. Abre la URL en Safari › Compartir › **Añadir a pantalla de inicio** y ábrela desde el icono.
2. Pon el móvil fijo en el soporte, elige **Coche** y pulsa **Calibrar** con el coche parado.
3. **Arrancar motor**. Sal acelerando normal: en los primeros metros aprende hacia dónde es "adelante".
4. Ajusta la **Sensibilidad** (6–8 para modo eléctrico). Con "Mezclar con mi música" suena encima de Spotify.
   Ojo: en modo mezcla iOS silencia la app si el iPhone está en modo silencio.

## Archivos
- `index.html` — interfaz, simulación de cambios, modo coche (acelerómetro + GPS), iOS, grabaciones propias.
- `synth.js` — el sintetizador. **Todos los parámetros del sonido están en `V12_PARAMS`, comentados**; el Urus cambia solo los que difieren, en `ENGINE_PRESETS.urus`.
  Para afinar en vivo, con el motor en marcha, en la consola: `v12.tune({ pops: 1, idleCov: 0.25 })`.
- `sw.js`, `manifest.webmanifest`, `icons/` — PWA (instalable y funciona sin conexión).

## Grabaciones propias
En "Grabaciones propias" puedes cargar hasta 3 bucles por motor (ralentí, medio, alto) e indicar a qué rpm se grabaron.
Usa grabaciones tuyas o con licencia libre (CC0). El petardeo y el crack del cambio se siguen sintetizando encima.
