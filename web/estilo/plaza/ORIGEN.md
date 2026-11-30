# Plaza de Cervantes: paisaje de tinta verde

> **Archivo histórico (30/11/2026).** Regalo ya no carga este paisaje ni sus controles.
> La versión activa, su modo nocturno y sus pruebas se mantienen en
> [espora-net/web](https://github.com/espora-net/web/tree/master/estilo/plaza).
> Lo que sigue describe el kit original conservado como referencia.

Kit compartido por **www.espora.net** y **regalo.espora.net**. Su origen está en
[`espora-net/regalo/web/estilo`](https://github.com/espora-net/regalo/tree/main/web/estilo).
No consulta la casa, no pide geolocalización y no envía datos del visitante.

## Grabado y nidos

La referencia es la [vista panorámica sur de Raimundo Pastor, 8/11/2014](https://commons.wikimedia.org/wiki/File:Alcal%C3%A1_de_Henares_(RPS_08-11-2014)_Plaza_de_Cervantes.png),
con la versión aclarada por MarioLP24 en 2019. Licencia
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

Cambios: interpretación como grabado, edición asistida por IA en tinta verde,
retirada de aves y follaje del maestro y adición de capas procedurales animadas.
El maestro, los carteles estáticos y la ilustración resultante se comparten bajo
**CC BY-SA 4.0**, con atribución a la fotografía de Raimundo Pastor. El código
propio tiene la licencia MIT del repositorio.

Los tres nidos se contrastaron con la fotografía, no con las agujas inventadas
del grabado anterior:

| Edificio | Apoyo representado |
| --- | --- |
| Capilla del Oidor | Lado derecho de la cubierta de la pequeña linterna, junto al chapitel |
| Torre antigua de Santa María, en la plaza | Plataforma a la derecha de la cubierta principal, por debajo del chapitel |
| Ayuntamiento | Plataforma/cubierta lateral derecha del cuerpo del chapitel, por encima del reloj |

La [ruta de las cigüeñas de Alcalá](https://www.turinea.com/es/cu/4-357/2-ruta-de-las-ciguenas-por-alcala-de-henares.html)
sirve de contexto. No se confunde la torre de la plaza con la iglesia de Santa
María de la calle Libreros. Es una interpretación de esa referencia histórica,
**no un censo actual**: seis aves ilustradas, como máximo una en el aire.

El primer plano tiene transparencia real en el cielo: la luz, las estrellas y
los vuelos lejanos se dibujan detrás de las fachadas, no encima de ellas.
La arquitectura no se deforma ni se desplaza.

## Astronomía y orientación

Se reutilizan el motor y las funciones de cielo de Inicio, sin sus configuraciones
domésticas. Solo se incluye la ubicación pública de la plaza:
**40.482594°, −3.364294°, 588.1 m**. Referencia:
[Plaza de Cervantes](https://es.wikipedia.org/wiki/Plaza_de_Cervantes_(Alcal%C3%A1_de_Henares)).

`calcularCielo(fecha, ubicacion, catalogo)` calcula posiciones topocéntricas,
refracción media para Sol y Luna, fase y orientación lunar, libración y estrellas
J2000 con movimiento propio y aberración anual. Usa el instante UTC del reloj del
navegador; un reloj incorrecto dará una hora incorrecta. El calendario vegetal
usa **Europe/Madrid**, independientemente del huso del visitante.

La ventana azimutal es **90–270°**: este a la izquierda, sur en el centro y oeste
a la derecha. No se comprime un panorama de 360° ni se pegan al borde los astros
que están al norte. En el lienzo de 1536 × 922:

```text
x = 768 + (azimut - 180) × 1536 / 180
y = 620 - altura × 580 / 90
```

Es una **proyección angular ilustrada**, no la calibración óptica de la fotografía.
El Sol (26 unidades de diámetro) y la Luna (30) se amplían para ser legibles.
Las efemérides se actualizan cada 30 segundos y las posiciones se interpolan
entre muestras. Los objetos bajo el horizonte o fuera de campo no aparecen;
la máscara oculta los que quedan detrás de los edificios. La fase de la Luna
no se sustituye por una foto de luna llena.

| Recurso incluido | Procedencia y licencia |
| --- | --- |
| Astronomy Engine 2.1.19 | [cosinekitty/astronomy](https://github.com/cosinekitty/astronomy), Don Cross, MIT; `vendor/astronomy-engine-2.1.19/LICENSE.txt` |
| 2072 estrellas hasta magnitud V 5.2 | HYG 4.1, David Nash, [astronexus/HYG-Database](https://github.com/astronexus/HYG-Database), CC BY-SA 4.0; metadatos en `catalogo-estrellas.json`, licencia en `vendor/hyg-4.1/` |
| Albedo lunar 1024 × 512 | LRO/LROC y LOLA, NASA/GSFC/ASU; [NASA SVS CGI Moon Kit](https://svs.gsfc.nasa.gov/4720/), visualización de Ernie Wright; dominio público salvo excepción. Fuente, condiciones y huellas en `vendor/luna-lro/ORIGEN.txt` |

La contaminación lumínica y el brillo lunar limitan el número de estrellas
dibujadas. La luz de las farolas es artística; no se consulta meteorología,
alumbrado real ni sensores. No se simulan eclipses ni sombras del relieve lunar.

## Cigüeñas y estaciones

Las aves tienen cuello extendido, pico largo, patas retrasadas y primarias negras
individuales. Hombros y muñecas se articulan en tres dimensiones, con perspectiva,
alabeo, fases de aleteo diferentes, planeo y separación entre aves. Los despegues
y aterrizajes recorren curvas continuas. Al bajar el Sol de −1° regresan; solo
después de posarse recogen la cabeza y descansan sobre una pata. Al abrir la web
de noche ya están dormidas, sin vuelos nocturnos de arranque.

También de día arrancan todas en sus nidos. Los vuelos son ocasionales y se
alternan entre aves: **2–4 minutos de descanso colectivo** antes del primer
despegue y entre un aterrizaje y el siguiente despegue. El tiempo de descanso
solo avanza mientras el paisaje está animándose y es de día. En el nido miran,
se acicalan las plumas, estiran cuello/ala y cambian suavemente el peso sin
desplazar sus apoyos; esos gestos cesan al dormir.

Los árboles de las hileras son **plátanos de paseo, Platanus × hispanica**,
según [Manuel Peinado, botánico y profesor emérito de la UAH](https://www.alcalahoy.es/2026/07/14/quien-ha-espolvoreado-la-plaza-de-cervantes-por-manuel-peinado/).
No se han modelado como *Acer pseudoplatanus*. La cita identifica la especie;
la ilustración no representa una enfermedad del arbolado.

El calendario interpola brotes en marzo–abril, copas verdes en verano, ocres y
caída en octubre–noviembre y ramas desnudas en invierno. Las hojas tienen lóbulos
y nervios. Hay hojarasca, cambios de tono del césped, hojas en los rosales y
floración principal de primavera/verano con rebrote otoñal. Las fechas son una
aproximación fenológica, no observaciones de los árboles ni predicciones de lluvia.
La estación del rótulo sí cambia en el equinoccio o solsticio astronómico.

## Accesibilidad, rendimiento y reproducción

El módulo ligero `plaza.js` carga la escena solo al acercarse al pie. Tiene
**Pausar/Animar paisaje**, explicación ES/EN y seguimiento del idioma de Regalo
sin reconstruir formularios. `prefers-reduced-motion` muestra un fotograma sin
movimiento; el visitante puede activarlo expresamente. Se suspende al ocultar
la pestaña o salir de pantalla. Volver a mostrarla sincroniza el cielo con el
instante actual, sin saltos de posición de las aves.

La línea **Hora de Alcalá / Alcalá time** recorre de 00:00 a 23:59 el día actual
en `Europe/Madrid`, aunque el visitante esté en otro huso. La hora elegida queda
fija y **Ahora / Now** vuelve al reloj real. Flechas: cinco minutos; Re Pág/Av Pág:
una hora; Inicio/Fin: los extremos del día. En el salto de primavera, una hora
inexistente avanza el hueco (02:30 → 03:30); en otoño se toma la primera ocurrencia
de una hora repetida. La lectura muestra la hora realmente representada.

El cambio es exclusivo de la escena: no sustituye `Date`, no cambia formularios
ni afecta a la API o a los sorteos. No se guarda al recargar. Se conserva al cambiar
el idioma de Regalo y funciona en pausa o con movimiento reducido, repintando
solo el instante elegido. Un salto manual sitúa las aves de nuevo en los nidos
para mostrar su reposo correcto; el anochecer natural mantiene el regreso continuo.

Objetivo de 30 fps; simulación con paso de 1/60 s, DPR máximo 2 y lienzo limitado a
2400 píxeles de ancho. La arquitectura, el jardín y las copas se almacenan en
capas, no se vuelven a generar todas las hojas en cada fotograma. No hay CDN,
dependencias de la API de Regalo ni estilos/scripts en línea. Si falla un recurso,
se muestra el error y queda el grabado estático; sin JavaScript queda el cartel.

En el repositorio de Regalo, `arte/plaza-verde-maestro.png` es la base sin aves ni
hojas y `arte/plaza-poster.png` el fotograma estático. Con Pillow de
`arte/requirements.txt`, `python arte/preparar-plaza.py` genera AVIF, WebP y JPEG
en 640/1024/1536 y el primer plano transparente. **El cartel no se usa para extraer
la máscara**, para no dejar aves o follaje inmóviles dentro de ella.

`node --test pruebas/plaza.test.mjs` comprueba proyección, fase, estaciones, cambios
de hora y media hora de vuelos esporádicos con sus transiciones y gestos en el nido.
`pruebas/plaza-browser.mjs` usa el Playwright ya declarado
en `api/`, captura las estaciones, comprueba movimiento/pausa/hora simulada/fallback y compara
el mismo instante desde husos distintos. `POSTER=1` guarda un nuevo cartel de verano
en su directorio de resultados. Las órdenes completas están en el README de Regalo.
