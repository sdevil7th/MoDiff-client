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
        'Cambia el tamaño de una foto y revisa el resultado sin descargar modelos. Necesitas una imagen local y el servidor de MoDiff conectado. Los botones de la aplicación conservan sus nombres en inglés.',
      steps: [
        [
          'Abre un lienzo vacío',
          'En Workflows, selecciona Empty workflow. Si ya tienes un proyecto abierto, pulsa New para trabajar en otra pestaña.',
        ],
        [
          'Añade una imagen',
          'Abre Node library a la izquierda, busca Load Image y selecciona Media Input. Elige una foto propia y espera a que aparezca la miniatura.',
        ],
        [
          'Cambia el tamaño',
          'Busca Resize en Node library y comprueba que sea la acción que aparece debajo de Process Image. Añade el nodo. Arrastra desde la salida Image de Media Input hasta la entrada de imagen de Process Image. Elige un tamaño menor.',
        ],
        [
          'Revisa el resultado',
          'Arrastra el conector de salida hasta un espacio vacío del lienzo. Elige Preview Image entre las opciones compatibles. Pulsa Run una vez y compara la imagen de Preview con la original.',
        ],
        [
          'Guarda el trabajo',
          'Pulsa Save y ponle nombre al flujo. Puedes abrirlo desde Workflow library, en My workflows. Para obtener un archivo de imagen, conecta la salida de Process Image a Export con la acción Save Image y vuelve a pulsar Run.',
        ],
      ],
      tip: 'Si no puedes conectar dos nodos, comprueba las etiquetas de los conectores. Una imagen, un archivo de imagen y una representación codificada por el modelo pueden tener tipos distintos.',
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
          'Custom respeta los ajustes de cada nodo. En Model Setup, revisa el dispositivo, la precisión y las opciones para trasladar pesos. En Metal, mantén los pesos en memoria. No se admite trasladarlos a la CPU ni al disco durante la ejecución. Más espacio en disco no amplía la memoria unificada.',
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
      summary: 'Empieza con una plantilla ya conectada, cambia un ajuste y compara los resultados.',
      steps: [
        [
          'Elige una plantilla',
          'Selecciona Text to image o abre Browse templates. Busca una tarea o un modelo. La vista previa muestra un resultado anterior. Consulta Setup para saber qué necesita tu equipo.',
        ],
        [
          'Elige un modelo compatible',
          'Revisa el modelo y la tarea en Model Setup. Conserva el tamaño y el número de pasos iniciales para la primera prueba. Cambiar de modelo puede cambiar las entradas disponibles. Revisa los cambios propuestos antes de aplicarlos.',
        ],
        [
          'Describe una escena concreta',
          'Prueba con «Una taza de cerámica verde sobre una mesa de madera, luz de ventana desde la izquierda, fotografía cenital». Indica el sujeto, la composición y la luz. Añade una instrucción negativa solo si el modelo la admite.',
        ],
        [
          'Compara los resultados',
          'Mantén la misma semilla y cambia una parte del texto. Compara las imágenes en Gallery. El número de pasos influye en el tiempo de cálculo. La intensidad de la guía determina cuánto sigue el modelo las instrucciones. Los valores útiles dependen del modelo.',
        ],
      ],
      tip: 'Para cambiar el estilo de una foto, prueba Image to image y describe la escena final. Para dar una orden concreta, como «sustituye la taza por un jarrón», usa Image edit.',
      terms: ['texto a imagen', 'prompt', 'semilla', 'generar', 'pasos', 'ejemplo', 'galería'],
    },
  ],
  [
    'mask',
    {
      group: 'Crear',
      title: 'Seleccionar y editar parte de una imagen',
      summary:
        'Pinta una máscara, selecciona un objeto o descríbelo por su nombre. Revisa la selección antes de modificar la imagen.',
      steps: [
        [
          'Elige una herramienta',
          'En Media Input, abre Edit image and guides. Usa Magic Select para zonas de color similar o bordes claros. Ajusta la tolerancia y comprueba el contorno. Para un objeto entero, prueba Smart Object. Se ejecuta en la CPU local y puede pedir archivos de modelo adicionales.',
        ],
        [
          'Ajusta el contorno',
          'Haz clic dentro del objeto o escribe una frase breve en Find by name. Pulsa Find object. Marca los errores con Exclude point. Acepta con Use selection o pulsa Discard para conservar la máscara anterior.',
        ],
        [
          'Indica qué puede cambiar',
          'Add suma zonas, Subtract las resta y Replace empieza de nuevo. En Edit mask, el blanco marca lo que se puede editar y el negro lo protegido. Protect selection invierte el área de edición. Corrige los detalles con el pincel.',
        ],
        [
          'Aplica el cambio',
          'Elige Edit with a model y revisa el nuevo flujo. Para rellenar una zona, conecta la imagen original a Source y la máscara a Mask. Describe el relleno, ejecuta el flujo y revisa los bordes. Usa PNG para conservar sin pérdidas los píxeles protegidos.',
        ],
      ],
      tip: 'Para dar instrucciones distintas por zona, usa Region prompts. Cada paso parte del resultado anterior. Si las zonas se solapan, el último cambio puede reemplazar el primero. Guarda una copia para poder ajustar las formas.',
      terms: ['quitar objeto', 'fondo', 'selección', 'recortar', 'proteger', 'pincel', 'rellenar'],
    },
  ],
  [
    'references',
    {
      group: 'Crear',
      title: 'Guías, referencias y ampliación del lienzo',
      summary:
        'Elige la entrada que indica al modelo qué debe conservar. Además del tipo de conector, comprueba que el modelo admita la guía.',
      steps: [
        [
          'Sigue un contorno o una postura',
          'Abre Edit image and guides en Media Input. Crea una guía con Structure guide o un mapa de bordes con Control Map. Conéctala a Control en un flujo compatible de Image conditioning. Elige un modelo de control que admita ese tipo de guía.',
        ],
        [
          'Usa varias imágenes',
          'Selecciona Edit with image references. Añade el sujeto principal y las referencias en el orden solicitado. Identifica cada imagen por su posición en el texto y comprueba el límite del modelo antes de añadir más.',
        ],
        [
          'Orienta el estilo',
          'Si el flujo admite IP-Adapter, conecta la referencia al codificador de imagen. Verifica en Setup que el adaptador sea compatible con el modelo. Empieza con una referencia y ajusta la intensidad poco a poco.',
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
          'Abre Edit clip en la fuente de vídeo. Elige un intervalo y revisa un fotograma dentro de él. Apply guarda la edición en el nodo y Cancel conserva la última versión aplicada. Usa Process Video para recortar, invertir o extraer fotogramas en otra etapa.',
        ],
        [
          'Sigue un objeto',
          'Elige Track a region, pausa en un fotograma claro y marca el objeto. Revisa el contorno antes de aceptarlo. Activa Follow motion, elige una dirección y mira la vista previa. Corrige los desvíos tras cortes u obstáculos. Conecta el vídeo de la máscara a un flujo de edición compatible.',
        ],
        [
          'Monta y exporta',
          'Prepara los planos con Storyboard. Conecta los clips en orden con Assemble Clips. Comprueba los fotogramas por segundo, la duración de las transiciones y la pista de sonido final. Usa Export Video with Audio para guardar con sonido y reproduce el principio y el final.',
        ],
      ],
      tip: 'La vista previa de una guía de movimiento muestra la trayectoria prevista. Comprueba también el movimiento del vídeo generado.',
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
          'Usa Load Audio en Media Input. Abre Edit audio, escucha el intervalo, recórtalo y aplica el cambio. Si grabas desde el navegador, permite el acceso al micrófono solo durante la grabación.',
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
          'Añade Text Value, conéctalo a Process Text/Data y elige la operación. Usa Items to List para reunir varias entradas. Divide una colección ordenada en lotes pequeños para trabajar por grupos.',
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
        'Cada nodo realiza una tarea. Las conexiones transmiten valores entre conectores. Un bloque agrupa pasos reutilizables y presenta sus propias entradas y salidas.',
      steps: [
        [
          'Encuentra una acción',
          'Abre Node library y busca una tarea como Resize. Si una etapa tiene varias acciones, despliega la flecha y elige una. Haz clic para insertarla o arrastra la tarjeta hasta su posición. Abre Help en la tarjeta para consultar las entradas.',
        ],
        [
          'Conecta dos nodos',
          'Arrastra una salida hasta una entrada compatible o suéltala en el lienzo vacío para buscar nodos que puedan recibirla. El valor conectado tiene prioridad. Al desconectar, se recupera el valor guardado si el campo lo admite.',
        ],
        [
          'Inspecciona un grupo',
          'Expande el bloque para ver las etapas. Arrastra un nodo para cambiar su posición. Para meterlo en un bloque o sacarlo, mantén pulsado Ctrl en Windows o Linux, o Command en Mac, mientras lo arrastras. Revisa las conexiones y usa Undo para deshacer el cambio si hace falta.',
        ],
        [
          'Reutiliza una composición',
          'Selecciona nodos relacionados y crea un bloque. Revisa sus entradas y salidas públicas en Configure Interface. Guarda una copia e insértala desde Saved Blocks. Run Block también requiere conectar las entradas que vienen de fuera del bloque.',
        ],
      ],
      tip: 'Inspect node muestra los parámetros, la interfaz y la implementación. Para encontrar funciones especializadas, usa Show task stages, busca por acción o revisa la lista de implementaciones.',
      terms: ['cable', 'puertos', 'arrastrar', 'soltar', 'anidar', 'agrupar', 'conectores'],
    },
  ],
  [
    'adapters',
    {
      group: 'Herramientas del flujo',
      title: 'Adaptadores y ajustes de ejecución',
      summary:
        'Prepara una prueba pequeña que puedas repetir para comparar los resultados del modelo y el consumo de recursos.',
      steps: [
        [
          'Prueba un LoRA',
          'Verifica el modelo base y la revisión del adaptador. Añade un adaptador compatible, ajusta su intensidad y conéctalo al modelo. Mantén fijas la entrada, las instrucciones y la semilla. Compara el resultado con y sin el adaptador.',
        ],
        [
          'Combina estilos',
          'En Adapter Stack, combina pesos compatibles. Revisa el orden, los nombres y las intensidades. Comprueba la mezcla activa antes de modificarla. El flujo guarda referencias a los pesos, así que conserva los archivos.',
        ],
        [
          'Verifica la atención',
          'En Model Setup, abre Runtime settings y luego Attention. Empieza con Automatic. Check this device prueba una operación pequeña en el servidor. Verify on next run comprueba qué método usa el modelo al quitar ruido. Consulta Run details después de una generación nueva.',
        ],
        [
          'Valora la cuantización',
          'Una precisión menor puede reducir el uso de memoria. Verifica el formato del modelo, el dispositivo y el paquete necesario. Descargar el modelo sin cuantizar deja pendiente la instalación del motor de cuantización. Compara la calidad y la memoria medida con una ejecución real.',
        ],
      ],
      tip: 'Un resultado en caché conserva los datos de la generación original. Para comparar tiempos, usa las mismas entradas y precisión, con los componentes del modelo en los mismos dispositivos.',
      terms: ['atención', 'cuantizar', 'ajustes', 'rendimiento', 'pesos', 'adaptador'],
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
