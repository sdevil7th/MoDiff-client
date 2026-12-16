import type { GuideTopic } from './userGuide.ts';

// Button names and paths match what users see in the English application.
type Translation = Pick<GuideTopic, 'group' | 'title' | 'summary' | 'steps' | 'tip' | 'terms'>;
export const spanishGuides = new Map<string, Translation>([
  [
    'first',
    {
      group: 'Primeros pasos',
      title: 'Tu primer flujo de trabajo',
      summary:
        'Crea una copia más pequeña de una foto. Cada tarjeta es un nodo que realiza una tarea. Las tarjetas conectadas forman un flujo de trabajo. Solo necesitas una imagen local y el servidor de MoDiff conectado. No hace falta descargar modelos.',
      steps: [
        [
          'Empieza con tres tarjetas o con el lienzo vacío',
          'Pulsa Abrir ejemplo para ver las tarjetas ya conectadas en otra pestaña. Elige tu foto y ajusta el tamaño antes de pulsar Run. Si prefieres montarlo paso a paso, pulsa New y elige Empty workflow en Workflows.',
        ],
        [
          'Añade una imagen',
          'En el lienzo vacío, abre Node library a la izquierda. Busca Load Image y selecciona Media Input. Elige una foto propia y espera a que aparezca la miniatura.',
        ],
        [
          'Conecta la imagen',
          'Busca Resize y añade Process Image con esa acción. Arrastra desde el cuadrado junto a Image en la parte inferior derecha de Media Input hasta Image en la parte inferior izquierda de Process Image. Una línea debería unir las tarjetas.',
        ],
        [
          'Reduce el tamaño a la mitad',
          'Si la foto mide 1200 × 600, pon 600 en Resize Width y 300 en Resize Height. Para otro tamaño, divide ambas medidas entre dos para conservar las proporciones.',
        ],
        [
          'Revisa el resultado',
          'Si has creado las tarjetas, arrastra Processed Image a un espacio vacío del lienzo y elige Preview Image. Pulsa Run una vez. En Preview deberías ver la misma escena con el nuevo tamaño.',
        ],
        [
          'Guarda el trabajo',
          'Pulsa Save y ponle nombre al flujo. Puedes abrirlo desde Workflow library, en My workflows. Para obtener un archivo de imagen, conecta la salida de Process Image a Export con la acción Save Image y vuelve a pulsar Run.',
        ],
      ],
      tip: 'Si la conexión falla, lee las etiquetas junto a los cuadrados. Para este ejercicio usa la salida Image. Un nombre de archivo o una imagen codificada para un modelo contienen otro tipo de información.',
      terms: ['empezar', 'ejemplo', 'redimensionar', 'primer proyecto', 'foto', 'vista previa', 'tutorial'],
    },
  ],
  [
    'setup',
    {
      group: 'Primeros pasos',
      title: 'Configurar modelos y paquetes',
      summary:
        'Consulta los requisitos del flujo que quieres ejecutar. Abrir una plantilla o revisar los requisitos no instala nada.',

      steps: [
        [
          'Comprueba el entorno',
          'Abre Setup en el panel derecho. Elige Whole workflow o una etapa. La instalación normal del servidor con uv incluye Diffusers, Transformers y PEFT. El cliente usa npm. Si faltan paquetes básicos, repara el entorno del servidor para tu dispositivo.',
        ],
        [
          'Revisa los archivos',
          'En Model artifacts, confirma el nombre del modelo, la revisión exacta, la licencia y el tamaño de la descarga. Algunos repositorios requieren una cuenta de Hugging Face y autorización del propietario. Nunca pegues credenciales en instrucciones ni en archivos del flujo.',
        ],
        [
          'Activa solo lo necesario',
          'En Extra feature packages, revisa los paquetes opcionales que pide la tarea. Instala y activa solo los necesarios. Termina las ejecuciones y guarda el trabajo antes de reiniciar el proceso de ejecución. Al reconectar, actualiza la lista de requisitos.',
        ],
        [
          'Prepara el trabajo sin conexión',
          'En System prerequisites, revisa los requisitos del dispositivo y las herramientas multimedia. Descarga también los adaptadores y codificadores que vayas a usar. Prueba una entrada local antes de desconectarte. Las importaciones web requieren acceso a internet.',
        ],
        [
          'Comprueba el almacenamiento',
          'En Models, abre Local files y pulsa Check storage. Revisa las descargas parciales y las dependencias antes de borrar archivos. Otros flujos guardados pueden usar un modelo aunque no aparezca en los resultados recientes.',
        ],
      ],
      terms: ['instalar', 'descargas', 'disco', 'dependencias', 'reparar', 'sin internet', 'licencia'],
    },
  ],
  [
    'memory',
    {
      group: 'Primeros pasos',
      title: 'Memoria y modos de ejecución',
      summary:
        'El botón de memoria determina dónde se ejecuta el flujo. La flecha junto a Run indica cuándo se ejecuta. Ambos ofrecen una opción Auto.',
      steps: [
        [
          'Empieza con memoria automática',
          'Selecciona Auto en el botón de memoria. Abre Workflow resources para comprobar los modelos conectados, la memoria libre y los posibles bloqueos. Un modelo instalado puede necesitar más memoria u otro dispositivo.',
        ],
        [
          'Identifica tu dispositivo',
          'En los Mac con chip de Apple, Metal (MPS) comparte memoria con la CPU. NVIDIA usa CUDA. Algunas configuraciones de AMD en Linux usan ROCm y ciertos equipos Intel ofrecen XPU. La compatibilidad depende de la tarea, la precisión y los paquetes. Comprueba el entorno activo en Setup.',
        ],
        [
          'Configura la memoria manualmente',
          'Custom conserva tus ajustes en cada nodo. En Model Setup, offload permite trasladar partes del modelo a la memoria de la CPU o al disco para liberar memoria de la GPU. Puede ralentizar la ejecución. En Metal no existe esa opción y el modelo debe caber en la memoria compartida.',
        ],
        [
          'Ejecuta una vez o repite',
          'Pulsa Run una vez. Si el equipo está ocupado, Queue añade una copia del flujo a la cola. En Run mode, Auto repite al cambiar parámetros y Loop repite continuamente. Pulsa Stop para detener las repeticiones y revisa Queue antes de empezar otra vez.',
        ],
      ],
      tip: 'En un Mac con chip de Apple y 16 GiB, prueba Unconditional image con google/ddpm-cifar10-32. Genera una imagen de 32 × 32 sin texto. Para SDXL en Auto se necesitan al menos 32 GiB de memoria unificada y suficiente memoria libre.',
      terms: ['tarjeta gráfica', 'automático', 'ejecutar', 'cola', 'bucle', 'hardware', 'memoria unificada', 'detener'],
    },
  ],
  [
    'images',
    {
      group: 'Crear',
      title: 'Instrucciones, imágenes y plantillas',
      summary:
        'Describe una imagen, genérala y prueba un cambio. Este glosario explica los ajustes a medida que los usas. Los controles dependen del modelo.',
      steps: [
        [
          'Elige una plantilla',
          'Selecciona Text to image o busca una tarea o un modelo en Browse templates. Una plantilla es un flujo ya preparado. La vista previa muestra un resultado anterior. Consulta Setup para saber qué necesitas para ejecutarlo.',
        ],
        [
          'Elige un modelo compatible',
          'Revisa el modelo y la tarea en Model Setup. Conserva el tamaño y el número de pasos iniciales para la primera prueba. Si cambias de modelo, revisa qué entradas y conexiones se modificarán antes de aceptar.',
        ],
        [
          'Describe una escena concreta',
          'El prompt describe lo que quieres crear. Prueba con «Una taza de cerámica verde sobre una mesa de madera, luz de ventana desde la izquierda, fotografía cenital». Si el modelo admite un prompt negativo, úsalo para indicar qué evitar, por ejemplo, letras.',
        ],
        [
          'Qué orienta al modelo',
          'El condicionamiento es la información que guía el resultado. El texto describe la taza. Un contorno compatible también puede guiar su forma. Si te basta con una descripción, empieza solo con el texto.',
        ],
        [
          'Seed determina el punto de partida',
          'La semilla es el número que determina el patrón de ruido inicial. Déjala fija, cambia «verde» por «azul» y compara las fotos en Gallery. Cambia solo la semilla para obtener otra versión. Los resultados pueden variar entre dispositivos.',
        ],
        [
          'Steps determina cuántas veces se refina la imagen',
          'El modelo parte de una imagen con ruido y lo va reduciendo. Steps indica el número de pasos que intentará dar. Más pasos suelen requerir más tiempo. Si el modelo se entrenó para pocos pasos, añadir más puede empeorar el resultado.',
        ],
        [
          'Intensidad de guía y CFG',
          'La técnica CFG (classifier-free guidance) compara una predicción basada en tu texto con otra basada en un texto vacío o un prompt negativo. Si la taza sale de otro color, sube un poco CFG. Si los colores son excesivos, bájalo. Algunos modelos usan otro ajuste llamado Guidance Scale.',
        ],
        [
          'Strength indica cuánto puede cambiar una foto',
          'En Image to image, baja Strength para conservar más de la foto original. Súbelo para cambiarla más. Algunos modelos de edición siguen las instrucciones directamente y no ofrecen este ajuste.',
        ],
      ],
      tip: 'Para cambiar el estilo de una foto, prueba Image to image y describe la escena final. Para dar una orden concreta, como «sustituye la taza por un jarrón», usa Image edit.',
      terms: [
        'texto a imagen',
        'prompt',
        'semilla',
        'generar',
        'pasos',
        'ejemplo',
        'galería',
        'glosario',
        'condicionamiento',
        'intensidad de guía',
        'reducción de ruido',
        'prompt negativo',
      ],
    },
  ],
  [
    'magic-prompt',
    {
      group: 'Crear',
      title: 'Mejorar el prompt con Magic Prompt',
      summary:
        'Revisa una descripción ampliada antes de generar o editar una imagen. Esta herramienta opcional de Ideogram 4.6 se ejecuta localmente y requiere una configuración aparte para evaluación privada.',
      steps: [
        [
          'Comprueba la disponibilidad',
          'El servidor necesita el modelo BF16 compatible, los archivos del asistente y una extensión Magic Prompt de confianza en CUDA o ROCm. Consulta examples/ideogram_magic_prompt/README.md en el servidor. Revisa las condiciones y el código Python antes de activarla.',
        ],
        [
          'Empieza con una instrucción breve',
          'Escribe directamente en Generate Image o Edit Image. Prueba con «Una canoa roja en un lago con niebla al amanecer» o «Pinta la canoa de azul y conserva el reflejo». Conecta Model Setup directamente. Para editar, conecta las imágenes locales desde Media Input en el orden deseado.',
        ],
        [
          'Pide una sugerencia',
          'Pulsa Magic Prompt junto a Compose the scene o Direct the edit. Si se solicita, elige Use Custom memory. Comprueba el dispositivo y pulsa Preview. Solo se ejecuta el modelo de texto. Puede tardar varios minutos.',
        ],
        [
          'Revisa el texto',
          'Compara Original prompt con Suggested prompt. Abre Full caption si aparece y comprueba los textos entre comillas, los colores y los objetos. Regenerate solo cambia la semilla de la sugerencia. Pulsa Apply prompt para usarla o Cancel para conservar el original.',
        ],
        [
          'Compara las imágenes',
          'Pulsa Run. Para comparar, pulsa Restore original y repite con la misma semilla de imagen, tamaño, pasos y archivos de origen. La opción se conserva al guardar y volver a abrir el flujo hasta que cambies el texto aplicado a mano.',
        ],
      ],
      tip: 'Si falta el botón, comprueba que la extensión esté activa en este servidor y que el texto no llegue por una conexión. El flujo guardado puede contener ambos textos. Revísalo antes de compartirlo.',
      terms: ['mejorar el prompt', 'reescribir', 'ampliar descripción', 'mejorar instrucciones'],
    },
  ],
  [
    'continue-editing',
    {
      group: 'Crear',
      title: 'Seguir editando desde el historial de versiones',
      summary:
        'Elige una imagen anterior como punto de partida. Puedes reutilizar el flujo actual o abrir una edición nueva.',
      steps: [
        [
          'Abre el resultado',
          'Pulsa Continue editing en el nodo Preview de una imagen. Para recuperar un resultado guardado, usa primero Gallery → Restore workflow. Abrir de nuevo la plantilla inicia otro historial.',
        ],
        [
          'Elige una versión',
          'Selecciona una miniatura en Version history y revisa la imagen ampliada. Puedes elegir un resultado anterior o una sola imagen de un lote. El archivo debe seguir disponible en este servidor.',
        ],
        [
          'Reutiliza los ajustes',
          'Si Edit in ofrece This workflow, pulsa Use as source. Se sustituye la primera imagen de origen y se conservan los ajustes y el orden de las demás referencias. Usa Undo para recuperar la imagen anterior.',
        ],
        [
          'O prueba otro editor',
          'Elige un modelo compatible en Edit in y pulsa Open new edit. La pestaña original queda abierta. Usa esta opción cuando el flujo no tenga una fuente única que puedas sustituir.',
        ],
        [
          'Revisa el siguiente cambio',
          'Comprueba el texto, las máscaras y las guías necesarias para la imagen elegida. Pulsa Run cuando quieras empezar. Elegir una versión por sí solo no inicia la generación.',
        ],
      ],
      tip: 'Conserva los archivos de imagen en el servidor. El archivo del flujo por sí solo no permite recuperar una imagen eliminada.',
      terms: ['historial de versiones', 'seguir editando', 'imagen anterior', 'continuar edición'],
    },
  ],
  [
    'source-guides',
    {
      group: 'Crear',
      title: 'Dibujar un boceto o calcar una foto',
      summary:
        'Prepara una guía para un modelo que siga contornos. El mismo nodo Media Input puede suministrar la imagen original.',
      steps: [
        [
          'Empieza con un boceto en blanco',
          'En una fuente de imagen vacía, abre Source options → Draw sketch. Traza las formas principales con Draw or paint y pulsa Apply to source. El dibujo sale por Image. Si la fuente ya tiene imágenes, revisa cuál vas a sustituir.',
        ],
        [
          'O calca una foto',
          'Carga una foto en Media Input y abre Edit image and guides → Create an outline. Arrastra el divisor para comparar las líneas con la foto. Ajusta Edge detail hasta que se distingan las formas principales.',
        ],
        [
          'Adapta la guía al modelo',
          'En Outline settings puedes suavizar las líneas o invertir los colores con Invert outline colours. Comprueba si el modelo espera líneas claras sobre fondo oscuro o al revés. Pulsa Apply to source para guardar la guía editable.',
        ],
        [
          'Conecta la salida correcta',
          'Para una foto calcada, conecta Structure guide a una entrada de control compatible. La foto sigue saliendo por Image. Para un boceto dibujado directamente como fuente, conecta Image. Comprueba la etiqueta de la entrada antes de pulsar Run.',
        ],
      ],
      tip: 'Prueba Templates → Control & guidance → Edge-Guided Architecture. El dibujo de ejemplo ya está conectado desde Image hasta Control Image. Si calcas otra foto, cambia la conexión a Structure guide.',
      terms: ['dibujar un boceto', 'calcar', 'contorno', 'detectar bordes', 'guía de estructura'],
    },
  ],
  [
    'mask',
    {
      group: 'Crear',
      title: 'Seleccionar y editar parte de una imagen',
      summary:
        'Una máscara marca la zona que quieres editar. Para cambiar el color de una canoa y dejar intacto el lago, selecciona solo la canoa.',
      steps: [
        [
          'Selecciona por color o borde',
          'Elige Magic Select y haz clic dentro del objeto. Sube Colour tolerance para incluir más tonos. En Edge-aware, sube Edge sensitivity para detenerte ante cambios de color más pequeños. Estos ajustes afectan al último clic.',
        ],
        [
          'Combina varias selecciones',
          'Add es la opción inicial. Haz clic en otra zona para añadirla. Usa Subtract para quitarla o Replace para empezar de nuevo. Reset region borra la selección de la región actual. Undo la recupera.',
        ],
        [
          'O identifica un objeto entero',
          'Smart Object se ejecuta en la CPU local y puede requerir modelos adicionales. Haz clic dentro del objeto o descríbelo en Find by name. Marca las zonas no deseadas con Exclude point. Pulsa Find object, revisa el contorno y elige Use selection o Discard.',
        ],
        [
          'Indica qué puede cambiar',
          'Pulsa Inspect exact mask. El blanco marca la zona editable y el negro protege el resto. Si el agua aparece en blanco, usa Brush para corregir el borde.',
        ],
        [
          'Usa la selección en un flujo existente',
          'El relleno o inpainting modifica la zona seleccionada. Pulsa Apply to source. En Inpaint Image, conecta Image a Source y Edit mask a Mask. La salida Alpha mask indica la transparencia del original. En una foto puede verse completamente blanca.',
        ],
        [
          'O abre una edición nueva',
          'En Edit with a model, elige Automatic para editar la selección o Protect selection para cambiar el entorno. Elige un modelo, escribe la instrucción y pulsa Open edit workflow. Revisa la nueva pestaña antes de pulsar Run. Guarda en PNG para conservar los píxeles protegidos.',
        ],
      ],
      tip: 'Para dar instrucciones distintas por zona, usa Region prompts. Cada paso parte del resultado anterior. Si las zonas se solapan, el último cambio puede reemplazar el primero. Guarda una copia para poder ajustar las formas.',
      terms: [
        'máscara',
        'quitar objeto',
        'fondo',
        'selección',
        'recortar',
        'proteger',
        'pincel',
        'rellenar',
        'transparencia',
        'máscara de edición',
      ],
    },
  ],
  [
    'references',
    {
      group: 'Crear',
      title: 'Guías, referencias y ampliación del lienzo',
      summary:
        'Usa una guía de control para indicar la forma y posición de los objetos. Usa una imagen de referencia para orientar su apariencia. Comprueba en Setup qué admite el modelo.',
      steps: [
        [
          'Conserva la forma de la canoa',
          'En Image conditioning, elige un modelo que siga contornos. En Control Map, selecciona Canny Edge Detection y añade la foto. Conecta la salida Image a Control Image. Para SDXL con ControlNet de tipo Canny, elige RGB en Output Mode. Las guías de postura o profundidad requieren modelos específicos.',
        ],
        [
          'Usa varias imágenes',
          'Selecciona Edit with image references. Si el modelo admite dos imágenes, añade primero la canoa y luego una muestra de tela. Prueba con «Pinta la canoa de la imagen 1 con el estampado de la imagen 2». Mantén las fotos en ese orden.',
        ],
        [
          'Orienta el estilo',
          'Para imitar una acuarela, usa una pintura de referencia. En un flujo modular compatible, elige Adapter Stack → IP-Adapter Embeddings. Conecta Loaded denoiser de Model Setup a Denoise Model para que aparezca la entrada de imagen. Añade la pintura y ajusta la intensidad poco a poco.',
        ],
        [
          'Amplía la imagen',
          'Selecciona Outpaint, carga el original y ajusta los márgenes. Revisa el lienzo ampliado y la máscara. Describe qué debe continuar en cada borde. Busca huecos, uniones visibles y cambios en la imagen original.',
        ],
      ],
      tip: 'Una guía de control propone una estructura. La máscara delimita una zona. Si necesitas conservar parte de la imagen con exactitud, compara la composición final con el original.',
      terms: ['bordes', 'profundidad', 'postura', 'expandir', 'dibujo', 'referencias'],
    },
  ],
  [
    'video',
    {
      group: 'Crear',
      title: 'Crear y editar vídeo',
      summary:
        'Prueba primero con un plano corto. Comprueba el movimiento y los tiempos antes de generar un vídeo más largo.',
      steps: [
        [
          'Elige el punto de partida',
          'Usa Text to video para describir la escena o Image to video para empezar con una foto. Para fijar ambos extremos, elige Video from first and last frames y conecta cada imagen a su entrada. Describe el movimiento y la dirección de la cámara.',
        ],
        [
          'Edita en la línea de tiempo',
          'Para un recorte sencillo, conecta Load Video a Trim clip en Process Video y envía el resultado a Preview Video. Para editar la fuente, abre Edit clip y elige un intervalo. Pulsa Preview edit antes de Apply to source. Cancel conserva la versión anterior.',
        ],
        [
          'Sigue un objeto',
          'En Edit clip, pulsa Track a region → Mark an object to track. Pausa en un fotograma claro. Dibuja un recuadro o selecciona Magic Select en Correction shape. Revisa el contorno. En Between anchors elige Follow motion y ajusta Track direction.',
        ],
        [
          'Revisa la máscara en movimiento',
          'Pulsa Preview edit y revisa la máscara. Si hay un corte o se pierde el objeto, dibuja una corrección o pulsa Mark absent here. Pulsa Apply to source y conecta Edit mask video a un flujo compatible de relleno de vídeo.',
        ],
        [
          'Monta y exporta',
          'Prepara los planos con Storyboard. Conecta los clips en orden con Assemble Clips. Comprueba los fotogramas por segundo, la duración de las transiciones y la pista de sonido final. Usa Export Video with Audio para guardar con sonido y reproduce el principio y el final.',
        ],
      ],
      tip: 'Camera movement y Subject path guardan tiempos y posiciones en Shot plan. Muestran una vista previa del movimiento previsto. El vídeo queda intacto.',
      terms: ['animación', 'cámara', 'seguimiento', 'fotograma', 'película', 'montaje'],
    },
  ],
  [
    'audio',
    {
      group: 'Crear',
      title: 'Audio, música y transcripción',
      summary:
        'Prepara una grabación, genera una variación o convierte voz en texto. Escucha por separado la fuente y el resultado.',
      steps: [
        [
          'Prepara una grabación',
          'Conecta Load Audio a Trim audio en Process Audio y envía el resultado a Preview Audio. Para editar la fuente, abre Edit audio y arrastra sobre la forma de onda. Silence range conserva los tiempos. Delete range cierra el hueco y desplaza las marcas posteriores.',
        ],
        [
          'Marca el ritmo',
          'Abre Beats and cues. Usa Place beat en un instante concreto o pulsa Tap rhythm al escuchar. Find onsets in this window sugiere posibles pulsos. Escucha con Audition cue clicks, corrige las posiciones y pulsa Apply to source.',
        ],
        [
          'Mezcla o ajusta el volumen',
          'Usa Process Audio para recortar, igualar el volumen o mezclar pistas. Comprueba el inicio, la duración y el nivel de cada capa. Escucha la mezcla y comprueba que los pasajes más fuertes no se distorsionen.',
        ],
        [
          'Genera o continúa una pista',
          'Para crear sonido, usa un flujo de texto a audio. Para prolongar un clip, elige la continuación de audio. Describe instrumentos, ambiente y ritmo. Si sustituyes una parte, revisa el intervalo y escucha los dos puntos de unión.',
        ],
        [
          'Transcribe la voz',
          'Busca Transcribe Audio. Conecta la grabación y un modelo de reconocimiento de voz compatible. Revisa el idioma y las marcas de tiempo disponibles. Comprueba nombres y tiempos en Data Viewer antes de exportar el texto.',
        ],
      ],
      tip: 'Para obtener un archivo reutilizable, conecta Export Audio al sonido final. Comprueba la duración, los canales y la frecuencia de muestreo en un reproductor.',
      terms: ['voz a texto', 'sonido', 'canción', 'grabar', 'micrófono', 'pista'],
    },
  ],
  [
    'text',
    {
      group: 'Crear',
      title: 'Texto, datos, profundidad y 3D',
      summary: 'Usa el mismo lienzo para trabajar con información intermedia y otros resultados además de imágenes.',
      steps: [
        [
          'Escribe o describe',
          'Para generar texto, elige Generate Text. Para describir una escena, usa un modelo que acepte una imagen o un vídeo junto con la pregunta. Lee la respuesta en Data Viewer antes de usarla como instrucción.',
        ],
        [
          'Procesa datos',
          'Elige Select Line en Process Text/Data. Escribe Sunrise, Noon y Sunset en líneas separadas y conecta el resultado a Data Viewer. Con Line Index en 0, al pulsar Run verás Sunrise. Cambia el valor a 1 y vuelve a ejecutar para ver Noon.',
        ],
        [
          'Mide la profundidad',
          'Conecta una imagen a un flujo compatible con Predict Map. La vista en escala de grises distingue las zonas cercanas de las lejanas. Si hay una salida numérica, comprueba las unidades que ofrece el modelo antes de usarla para medir.',
        ],
        [
          'Revisa un objeto 3D',
          'Elige un flujo disponible en tu servidor que genere contenido 3D a partir de texto o de una imagen. Examina el giro del objeto desde varios ángulos. Comprueba qué formatos exporta el flujo si necesitas una malla editable.',
        ],
      ],
      terms: ['descripción', 'análisis', 'lista', 'datos', 'subtítulos'],
    },
  ],
  [
    'nodes',
    {
      group: 'Herramientas del flujo',
      title: 'Nodos, conexiones y bloques',
      summary:
        'Un nodo es una tarjeta que realiza una tarea. Sigue las conexiones desde el origen hasta Preview para ver cómo cambia la imagen. Un bloque agrupa varias tarjetas que quieres usar juntas.',
      steps: [
        [
          'Encuentra una acción',
          'La etapa indica la tarea, por ejemplo Process Image. La acción define qué hacer, como Resize para cambiar el tamaño o Crop para recortar. En Node library, pulsa Show task stages para explorar o busca una acción. Elígela con la flecha de la etapa y haz clic o arrastra la tarjeta al lienzo.',
        ],
        [
          'Crea una conexión',
          'Los cuadrados de la parte inferior son conectores. Arrastra desde una salida a la derecha de una tarjeta hasta una entrada compatible a la izquierda de otra. Suelta en un espacio vacío para ver opciones. Abre Help en la tarjeta para saber qué necesita cada entrada.',
        ],
        [
          'Encuentra un ajuste en el lienzo',
          'Deja la tarjeta y el campo a la vista. Si varias tarjetas usan la misma acción, selecciona una antes de abrir la guía. En Referencia de nodos, elige esa acción, selecciona un ajuste o conector y pulsa Mostrar en el lienzo para resaltarlo.',
        ],
        [
          'Comprueba de dónde viene un valor',
          'Si conectas un número al ajuste de anchura, la conexión determina el ancho. Al desconectarlo, se recupera el valor guardado en la tarjeta. Solo los ajustes con un conector de entrada pueden recibir valores de otro nodo.',
        ],
        [
          'Localiza el texto que usa el modelo',
          'Encode Inputs convierte el texto o las imágenes en números que el modelo puede utilizar. Si tu flujo incluye esta etapa, cambia «taza verde» por «taza azul» en Prompt. Conserva las conexiones con Generate Image. Algunos modelos realizan la codificación en la tarjeta de generación.',
        ],
        [
          'Convierte los latentes en una imagen',
          'Los latentes representan una imagen como una cuadrícula compacta de números. El VAE convierte los píxeles en latentes y viceversa. Generate Image suele decodificar el resultado. Si envías latentes a Preview, conecta un VAE compatible del mismo modelo cuando aparezca la entrada.',
        ],
        [
          'Inspecciona un grupo',
          'Expande el bloque para ver sus tarjetas. Arrastra una tarjeta para cambiar su posición en el lienzo. Para moverla dentro o fuera del bloque, mantén pulsado Ctrl en Windows o Linux, o Command en Mac, mientras la arrastras. Revisa las conexiones y usa Undo si hace falta.',
        ],
        [
          'Reutiliza un bloque para crear miniaturas',
          'Conecta dos tarjetas Process Image, primero Crop y después Resize. Selecciona ambas y elige Create Block. En Configure Interface, muestra la primera entrada de imagen y la salida final. Pulsa Save as new Block. Insértalo desde Saved Blocks y conecta otra foto. Run Block también necesita esa foto externa.',
        ],
      ],
      tip: 'En Referencia de nodos, busca Load Image. Selecciona Image en Salidas y después Process Image en Conectar a. Puedes explorar ambos extremos sin modificar el lienzo. En el lienzo, usa Inspect node para ver los ajustes actuales.',
      terms: [
        'cable',
        'puertos',
        'arrastrar',
        'soltar',
        'anidar',
        'agrupar',
        'conectores',
        'glosario',
        'latentes',
        'espacio latente',
        'decodificador',
        'codificador',
        'Cómo leer un nodo',
        'Conecta dos nodos',
        'Mostrar en el lienzo',
      ],
    },
  ],
  [
    'adapters',
    {
      group: 'Herramientas del flujo',
      title: 'Adaptadores y ajustes de ejecución',
      summary:
        'Un adaptador añade una habilidad o un estilo a un modelo compatible. Prueba un cambio cada vez con la misma imagen, el mismo texto y la misma semilla para ver su efecto.',
      steps: [
        [
          'Prueba un LoRA',
          'Un LoRA es un complemento pequeño entrenado para un modelo base. Para probar un estilo de acuarela en un modelo modular compatible, elige Adapter Stack → Lora. Selecciona un archivo compatible y conecta su salida a LoRA adapters en Model Setup. Compara con el original. Baja Scale si el efecto es excesivo.',
        ],
        [
          'Combina estilos',
          'Para añadir un trazo de lápiz, conecta la salida del primer Lora a Previous LoRAs en una segunda tarjeta Lora. Conecta la salida de la segunda a Model Setup. Comprueba que ambos archivos correspondan al mismo modelo base. Ajusta una intensidad cada vez y conserva los archivos tras guardar.',
        ],
        [
          'Cuándo cambiar el planificador',
          'El planificador o scheduler fija los niveles de ruido que usa el modelo al refinar la imagen. Conserva el inicial salvo que el flujo requiera otro. En flujos compatibles, usa Runtime Settings → Configure Scheduler. Compara con la misma semilla y el mismo número de pasos.',
        ],
        [
          'Verifica la atención',
          'La atención ayuda al modelo a relacionar las partes de la entrada. En Model Setup → Runtime settings → Attention, empieza con el ajuste inicial. Check this device hace una prueba pequeña. Pulsa Verify on next run y consulta en Run details qué método usó tu modelo.',
        ],
        [
          'Valora la cuantización',
          'La cuantización guarda los números del modelo con menos bits para ahorrar memoria. Puede afectar al detalle. Comprueba el formato del archivo, el dispositivo y los paquetes en Setup. Compara las imágenes y la memoria consumida tras una ejecución nueva.',
        ],
      ],
      tip: 'Un resultado en caché conserva los datos de la generación original. Para comparar tiempos, usa las mismas entradas y precisión, con los componentes del modelo en los mismos dispositivos.',
      terms: [
        'atención',
        'cuantizar',
        'ajustes',
        'rendimiento',
        'pesos',
        'adaptador',
        'glosario',
        'planificador',
        'cuantización',
      ],
    },
  ],
  [
    'files',
    {
      group: 'Herramientas del flujo',
      title: 'Guardar, recuperar y exportar',
      summary:
        'Guarda el flujo para seguir editándolo. Exporta los archivos multimedia para compartir el resultado final.',
      steps: [
        [
          'Guarda una copia con nombre',
          'Usa Save para guardar en My workflows. Elige Save as antes de crear una variante. Abre Workflow library para volver a un archivo guardado. Al borrar los datos del sitio puedes perder las pestañas del navegador.',
        ],
        [
          'Busca un resultado',
          'Abre una tarea terminada desde Queue o Session activity. En Gallery encontrarás los resultados guardados. Revisa sus ajustes en Result details y usa Restore workflow si el resultado conserva una copia del flujo.',
        ],
        [
          'Entrega el archivo',
          'En Gallery, abre Download y elige un archivo disponible. Para definir el formato en el lienzo, conecta una etapa Export compatible, configúrala y ejecuta el flujo. Abre el archivo final en otra aplicación para revisarlo.',
        ],
        [
          'Traslada el proyecto',
          'En la barra superior, Export ofrece Workflow package y Latest output package. Revisa los textos, las rutas y los archivos enlazados antes de compartir. En el otro equipo, importa el paquete, vuelve a conectar las entradas que falten y comprueba las revisiones de los modelos y las dependencias en Setup.',
        ],
      ],
      tip: 'Un paquete puede seguir dependiendo de archivos locales, código autorizado y pesos del modelo. Prueba una copia antes de eliminar los originales.',
      terms: ['copia de seguridad', 'historial', 'reabrir', 'compartir', 'privacidad', 'restaurar', 'descargar'],
    },
  ],
  [
    'custom',
    {
      group: 'Herramientas del flujo',
      title: 'Crear un nodo personalizado',
      summary:
        'Empieza con un ejemplo sencillo y un flujo de prueba. El código Python se ejecuta con los permisos de la cuenta que inicia el servidor.',
      steps: [
        [
          'Crea o importa',
          'Elige un ejemplo inicial como Prompt Style. Si ya tienes código, abre Import y revisa el archivo o el repositorio. Verifica el servidor seleccionado, las dependencias y el código fuente antes de habilitarlo.',
        ],
        [
          'Lee la interfaz',
          'Revisa el nombre de cada entrada y salida en la vista previa. Proporciona valores de ejemplo para las entradas obligatorias. La vista previa y la importación del flujo mantienen Python desactivado hasta que lo autorices.',
        ],
        [
          'Haz una prueba controlada',
          'Enable and test ejecuta el código revisado a través de la cola. Examina el resultado de ejemplo o el campo que genera el error. Corrige el borrador y vuelve a revisarlo antes de repetir la prueba. Conecta el nodo que funciona y guarda el flujo.',
        ],
        [
          'Actualiza con cuidado',
          'En Manage, comprueba los flujos afectados antes de pulsar Reload. Si un cambio de conector impide la recarga, recupera una versión compatible o adapta los flujos conectados. Desactiva el código que ya no uses y revisa los cambios en cada servidor.',
        ],
      ],
      tip: 'Una prueba ejecuta código real. Evita activar código desconocido solo para poder usar un flujo compartido.',
      terms: ['extensión', 'complemento', 'desarrollo', 'código', 'recargar'],
    },
  ],
  [
    'keyboard',
    {
      group: 'Consulta',
      title: 'Teclado y navegación',
      summary:
        'En macOS, sustituye Ctrl por Command. Antes de usar los atajos del flujo, cierra los cuadros de diálogo y sal de los campos de texto.',
      steps: [
        [
          'Ctrl+K',
          'Abre la paleta de comandos. Escribe una orden, usa las flechas y pulsa Intro. Busca help para volver a esta guía. Escape cierra el cuadro de diálogo.',
        ],
        [
          'Ctrl+S y Ctrl+Mayús+S',
          'Guarda el flujo actual o abre Save as. Para obtener una copia en JSON, abre el menú Save.',
        ],
        [
          'Ctrl+Z y Ctrl+Mayús+Z',
          'Deshaz o vuelve a hacer cambios en el lienzo. Supr o Retroceso elimina el elemento seleccionado.',
        ],
        [
          'Alt+Mayús+Flecha izquierda o derecha',
          'Con el foco en una pestaña de flujo, muévela una posición. En Mac usa Option en lugar de Alt.',
        ],
        [
          'Tab y Mayús+Tab',
          'Recorre los controles. Usa Jump to workflow canvas al principio de la página para ir al lienzo. En un equipo de escritorio, mueve el foco al separador del panel lateral y ajusta su ancho con las flechas izquierda y derecha.',
        ],
      ],
      tip: 'En pantallas estrechas, abre More toolbar actions para acceder a archivos y memoria. Mantén abierto un solo panel a la vez para dejar sitio al lienzo.',
      terms: ['atajos', 'teclado', 'accesibilidad', 'pantalla pequeña', 'paleta de comandos', 'móvil'],
    },
  ],
  [
    'trouble',
    {
      group: 'Consulta',
      title: 'Solución de problemas',
      summary:
        'Localiza el primer obstáculo y revisa la tarea afectada antes de cambiar ajustes o volver a intentarlo.',
      steps: [
        [
          'Sin conexión o sin flujos',
          'Comprueba que el servidor local está en marcha y abre la dirección que muestra el programa de inicio. Vuelve a conectar y actualiza las funciones disponibles. Si había una tarea en curso, revisa Queue y el historial antes de enviarla de nuevo.',
        ],
        [
          'Ejecución bloqueada',
          'Abre la incidencia en Studio. Comprueba las entradas obligatorias, las etapas desactivadas y los modelos elegidos. Revisa cada propuesta de Fix antes de aplicarla. En Setup, consulta los archivos de modelo y los requisitos específicos de este flujo.',
        ],
        [
          'Memoria insuficiente',
          'Abre Workflow resources. Guarda una copia antes de reducir las dimensiones, el número de fotogramas o el tamaño del lote. Si la memoria del dispositivo es insuficiente, prueba un modelo compatible más pequeño. El espacio en disco y la memoria libre de la GPU son límites distintos.',
        ],
        [
          'La tarea se detuvo o falló',
          'En Queue, abre la tarea y lee el error y la etapa indicada. Espera a que termine la cancelación o la recuperación. Antes de reintentar, confirma que el servidor está listo y que no hay otra copia pendiente. Los resultados anteriores siguen en Gallery.',
        ],
        [
          'Imagen vacía o inesperada',
          'Verifica que Preview reciba el resultado final y revisa el archivo guardado. Comprueba la máscara, el origen y el decodificador. Si una ejecución en precisión de 16 bits en Metal produce una imagen negra, prueba una configuración float32 compatible con suficiente memoria.',
        ],
      ],
      tip: 'Al pedir ayuda, incluye la tarea, el dispositivo, los ajustes relevantes y el error exacto. Elimina credenciales, rutas personales, instrucciones y archivos privados de los registros y las capturas.',
      terms: ['error', 'fallo', 'reconectar', 'imagen negra', 'vacío', 'problemas', 'cancelar'],
    },
  ],
]);

export const spanishStages = new Map([
  ['model-setup', 'Elige el modelo de la tarea y revisa sus requisitos antes de cargarlo.'],
  ['media-input', 'Abre una imagen, un vídeo o un archivo de audio. Revisa el origen y las salidas disponibles.'],
  [
    'generate-image',
    'Crea una imagen a partir de instrucciones o trabaja por separado con el muestreo y la decodificación.',
  ],
  ['edit-image', 'Transforma una imagen de origen mediante instrucciones y, si el modelo lo permite, una guía visual.'],
  ['inpaint-image', 'Rellena la parte seleccionada de la imagen. Revisa la máscara antes de generar.'],
  ['generate-video', 'Genera una secuencia de fotogramas. Usa una acción compatible si necesitas sonido sincronizado.'],
  ['generate-audio', 'Crea sonido, continúa una grabación o varía un fragmento con un modelo compatible.'],
  ['generate-text', 'Escribe una respuesta o describe contenido a partir de las entradas que admite el modelo.'],
  ['transcribe-audio', 'Convierte voz en texto y revisa el idioma y los tiempos disponibles.'],
  [
    'process-image',
    'Recorta, redimensiona, filtra o divide imágenes. Comprueba el tamaño y la proporción del resultado.',
  ],
  ['process-video', 'Edita la duración, los fotogramas y el color de un vídeo.'],
  ['process-audio', 'Ajusta la duración y el volumen de las pistas o mezcla varias capas de sonido.'],
  ['upscale', 'Aumenta la resolución de una imagen o de un vídeo. Comprueba el modelo y el factor de ampliación.'],
  ['preview', 'Inspecciona el resultado en el lienzo antes de exportar un archivo.'],
  ['export', 'Guarda el resultado en un archivo del formato adecuado para compartirlo.'],
  ['encode-inputs', 'Prepara texto, imágenes o vídeo en la representación que espera el modelo.'],
  ['references', 'Combina imágenes de referencia para guiar una generación compatible.'],
  ['prepare-mask', 'Prepara una máscara para seleccionar una zona de la imagen o seguirla a lo largo de un vídeo.'],
  ['control-map', 'Extrae bordes o trazos como guía estructural para un modelo compatible.'],
  ['predict-map', 'Estima un mapa a partir de una imagen. Distingue la vista previa del resultado numérico.'],
  ['separate-layers', 'Separa elementos de una imagen en capas para editarlos individualmente.'],
  ['render-3d', 'Genera y examina vistas de un objeto tridimensional.'],
  ['composite', 'Combina capas de imagen o vídeo mediante máscaras, transparencia o texto superpuesto.'],
  ['assemble-clips', 'Monta secuencias con cortes, transiciones, mosaicos o sonido.'],
  ['storyboard', 'Planifica las tomas de un vídeo y prepara las instrucciones y referencias de cada una.'],
  ['text-data', 'Introduce texto y transforma o consulta datos estructurados.'],
  ['collection', 'Agrupa elementos en listas ordenadas o distribúyelos en lotes.'],
  ['compare', 'Compara visualmente dos resultados con el mismo encuadre.'],
  ['parameter-set', 'Crea combinaciones de ajustes y semillas para hacer pruebas repetibles.'],
  ['model-component', 'Carga una parte de un modelo para conectarla a una etapa compatible.'],
  ['adapter-stack', 'Revisa y combina adaptadores compatibles con el modelo base.'],
  [
    'runtime-settings',
    'Planifica el uso del dispositivo, la precisión y la memoria. Revisa la configuración efectiva al ejecutar.',
  ],
  ['resource-action', 'Aplica ajustes o libera recursos cuando hayan terminado las tareas que los usan.'],
  ['build-model-artifact', 'Prepara una copia de los pesos del modelo con cuantización o adaptadores integrados.'],
  ['tensor-math', 'Aplica operaciones numéricas a tensores compatibles. Revisa sus dimensiones y tipos.'],
]);
