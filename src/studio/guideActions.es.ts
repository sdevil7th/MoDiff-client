// Keys identify catalog actions, never user-facing labels or custom modules.
// Process actions share a node, so match their saved operation as well.
const actions = new Map<string, [detail: string, ...aliases: string[]]>([
  [
    'modules.DiffusersImage.LoadPipeline',
    ['Elige un modelo de imagen compatible con la operación y revisa su revisión en Setup.'],
  ],
  [
    'modules.ModularDiffusers.ModelsLoader',
    ['Carga componentes compartidos para reutilizarlos en las etapas de un modelo modular.'],
  ],
  [
    'modules.DiffusersVideo.LoadPipeline',
    ['Selecciona un modelo de vídeo que admita las referencias y la duración que necesitas.'],
  ],
  [
    'modules.DiffusersAudio.LoadPipeline',
    ['Elige un modelo de sonido compatible con la generación o edición que vas a realizar.'],
  ],
  ['modules.DiffusersThreeD.LoadPipeline', ['Carga un modelo 3D que admita el tipo de entrada elegido.']],
  [
    'modules.HuggingFaceSpeech.LoadSpeechRecognitionModel',
    ['Prepara un modelo de reconocimiento de voz y comprueba los idiomas que admite.'],
  ],
  [
    'modules.HuggingFaceSpeech.LoadCTCSpeechRecognitionModel',
    ['Carga un modelo de reconocimiento de voz para conectarlo al transcriptor CTC.'],
  ],
  [
    'modules.HuggingFaceTransformers.LoadTextGenerationModel',
    ['Carga un modelo de lenguaje para producir texto a partir de instrucciones.'],
  ],
  [
    'modules.HuggingFaceTransformers.LoadImageTextToTextModel',
    ['Prepara un modelo que pueda responder preguntas sobre imágenes o vídeo.'],
  ],
  [
    'modules.HuggingFaceTransformers.LoadAnyToAnyModel',
    ['Comprueba las modalidades de entrada y salida admitidas por el modelo antes de conectarlo.'],
  ],
  [
    'modules.HuggingFaceTransformers.LoadDepthEstimationModel',
    ['Carga un modelo que estime la profundidad de una escena a partir de una imagen.'],
  ],
  ['modules.MediaSource.ReadLocalMedia', ['Elige un archivo local y revisa qué tipo de contenido detecta MoDiff.']],
  [
    'modules.Image.Load',
    ['Selecciona una imagen local y verifica el encuadre y la transparencia.', 'cargar imagen', 'abrir foto'],
  ],
  [
    'modules.MediaSource.LocalMedia',
    ['Abre un archivo multimedia local y conecta la salida que corresponda a tu tarea.'],
  ],
  ['modules.MediaSource.WebMedia', ['Indica una dirección web autorizada y comprueba el contenido antes de usarlo.']],
  [
    'modules.MediaSource.YouTubeMedia',
    ['Elige un vídeo de YouTube que tengas permiso de utilizar y revisa el fragmento seleccionado.'],
  ],
  ['modules.Audio.Load', ['Abre una grabación local y escucha el segmento que vas a procesar.', 'cargar audio']],
  ['modules.Video.Load', ['Abre un vídeo local y comprueba su duración y velocidad de fotogramas.', 'cargar vídeo']],
  [
    'modules.DiffusersImage.Generate',
    ['Describe la imagen que quieres generar. Mantén la semilla fija al comparar instrucciones.', 'texto a imagen'],
  ],
  [
    'modules.DiffusersImage.ControlGenerate',
    ['Añade una guía visual compatible para dirigir la estructura de la imagen.'],
  ],
  [
    'modules.DiffusersImage.UnconditionalGenerate',
    ['Genera sin instrucciones de texto con un modelo que admita este modo.'],
  ],
  [
    'modules.DiffusersImage.Denoise',
    ['Transforma el ruido inicial en una representación latente que después podrás decodificar.'],
  ],
  [
    'modules.ModularDiffusers.Denoise',
    ['Conecta los componentes y las condiciones del modelo modular para obtener latentes.'],
  ],
  [
    'modules.DiffusersImage.DecodeLatents',
    ['Convierte los latentes de imagen en píxeles con un decodificador compatible.'],
  ],
  [
    'modules.ModularDiffusers.DecodeLatents',
    ['Usa el decodificador del modelo modular para visualizar el resultado del muestreo.'],
  ],
  [
    'modules.DiffusersImage.Edit',
    ['Conecta la imagen de origen y describe los cambios que quieres aplicar.', 'editar imagen'],
  ],
  [
    'modules.DiffusersImage.ControlEdit',
    ['Conecta la imagen y la guía de control. Ajusta la fuerza del cambio y compara con el original.'],
  ],
  [
    'modules.DiffusersImage.Inpaint',
    ['Conecta la imagen y la máscara. Comprueba qué zona se regenerará antes de ejecutar.', 'rellenar área'],
  ],
  [
    'modules.DiffusersImage.ControlInpaint',
    ['Añade una guía compatible para dirigir el contenido de la zona enmascarada.'],
  ],
  [
    'modules.DiffusersVideo.Generate',
    [
      'Describe el movimiento, revisa las referencias disponibles y prueba primero una secuencia breve.',
      'generar vídeo',
    ],
  ],
  [
    'modules.DiffusersVideo.Denoise',
    ['Realiza el muestreo de vídeo en el espacio latente con las condiciones del modelo.'],
  ],
  [
    'modules.DiffusersVideo.DecodeLatents',
    ['Convierte los latentes de vídeo en fotogramas con el decodificador correspondiente.'],
  ],
  [
    'modules.DiffusersVideo.GenerateVideoAudio',
    ['Genera vídeo y sonido juntos con un modelo compatible. Comprueba la sincronización al reproducir.'],
  ],
  [
    'modules.DiffusersVideo.GenerateShotJob',
    ['Genera una toma a partir de un trabajo preparado con sus instrucciones y referencias.'],
  ],
  [
    'modules.DiffusersAudio.Generate',
    [
      'Describe el sonido. Si vas a continuar o editar una grabación, verifica también la entrada y el intervalo.',
      'generar audio',
      'crear música',
    ],
  ],
  [
    'modules.HuggingFaceTransformers.GenerateText',
    ['Escribe una instrucción y comprueba el límite de longitud de la respuesta.'],
  ],
  [
    'modules.HuggingFaceTransformers.GenerateImageVideoText',
    ['Conecta una imagen o vídeo, escribe una pregunta y revisa la respuesta de texto.'],
  ],
  [
    'modules.HuggingFaceTransformers.GenerateAnyToAny',
    ['Envía al modelo las entradas admitidas y conecta la salida que vayas a utilizar.'],
  ],
  [
    'modules.HuggingFaceSpeech.TranscribeAudio',
    ['Convierte la voz en texto. Revisa los nombres propios y las marcas de tiempo disponibles.', 'transcribir audio'],
  ],
  [
    'modules.HuggingFaceSpeech.TranscribeCTCAudio',
    ['Conecta el modelo CTC y la grabación. Comprueba el idioma y revisa la transcripción.'],
  ],
  ['modules.ImageOperations.ProcessImage', ['Elige una operación para la imagen y comprueba el resultado en Preview.']],
  [
    'modules.ImageOperations.ProcessImage/image_crop',
    ['Delimita el rectángulo que quieres conservar. Comprueba que quede dentro de la imagen.', 'recortar'],
  ],
  [
    'modules.ImageOperations.ProcessImage/image_upscale',
    [
      'Cambia el tamaño de la imagen y revisa cómo se ajusta a las proporciones de destino.',
      'redimensionar',
      'cambiar tamaño',
    ],
  ],
  [
    'modules.ImageOperations.ProcessImage/image_filter',
    ['Aplica un desenfoque gaussiano y revisa los detalles en los bordes.', 'desenfocar'],
  ],
  [
    'modules.Image.Resize',
    ['Adapta el tamaño de un lote o ajusta las dimensiones a un múltiplo que admita el modelo.'],
  ],
  ['modules.Image.ImageGrid', ['Reúne imágenes en una cuadrícula. Revisa el orden de las filas y las columnas.']],
  ['modules.Image.SplitImageGrid', ['Separa las celdas de una cuadrícula de imágenes. Usa la distribución original.']],
  ['modules.ImageOperations.AdjustImage', ['Ajusta brillo, contraste y color conservando la transparencia.']],
  ['modules.ImageOperations.FilterImage', ['Prueba el filtro en una imagen antes de aplicarlo a toda la colección.']],
  [
    'modules.ImageOperations.CropImage',
    ['Indica la esquina inicial y las dimensiones del rectángulo que se conservará.'],
  ],
  [
    'modules.ImageOperations.ResizeImage',
    ['Define las dimensiones y el modo de ajuste para imágenes con proporciones distintas.'],
  ],
  [
    'modules.ImageOperations.TileImage',
    ['Divide la imagen en piezas ordenadas por filas, de izquierda a derecha y de arriba abajo.'],
  ],
  [
    'modules.ImageOperations.StitchImages',
    ['Une las piezas en filas. Para reconstruir una imagen, conserva el número original de columnas.'],
  ],
  ['modules.ImageOperations.ImageChannels', ['Extrae los canales de imagen que quieras procesar por separado.']],
  ['modules.ImageFilters.GaussianBlur', ['Selecciona el dispositivo y la intensidad del desenfoque gaussiano.']],
  ['modules.ImageFilters.GuidedBlur', ['Usa una imagen guía para suavizar el contenido conservando los bordes.']],
  [
    'modules.ImageFilters.UnsharpMask',
    ['Recupera nitidez aumentando el contraste en los bordes. Vigila la aparición de halos.'],
  ],
  [
    'modules.ImageFilters.AdaptiveSharpening',
    ['Aumenta la nitidez según el detalle local y revisa si se amplifica el ruido.'],
  ],
  [
    'modules.Color.Invert',
    ['Invierte los colores para crear un negativo y compara el resultado con la imagen original.'],
  ],
  ['modules.Video.ProcessVideo', ['Selecciona la operación del vídeo y comprueba los tiempos antes de procesarlo.']],
  [
    'modules.Video.ProcessVideo/video_trim',
    ['Recorta el vídeo al intervalo indicado y revisa el primer y el último fotograma.', 'recortar vídeo'],
  ],
  [
    'modules.Video.ProcessVideo/video_reverse',
    ['Invierte el orden de los fotogramas para reproducir la secuencia hacia atrás.', 'invertir vídeo'],
  ],
  [
    'modules.Video.ProcessVideo/video_frame_extract',
    ['Extrae el último fotograma para revisarlo o usarlo como punto de partida de otra toma.'],
  ],
  [
    'modules.VideoConditioning.Normalize',
    ['Adapta las características del vídeo a las que espera la siguiente etapa.'],
  ],
  ['modules.Video.FrameExtract', ['Selecciona los fotogramas que quieras reutilizar como imágenes.']],
  [
    'modules.VideoConditioning.FirstLastFrames',
    ['Separa los fotogramas inicial y final de la secuencia para usarlos como referencias.'],
  ],
  ['modules.Video.Trim', ['Elige el inicio y el final del fragmento de vídeo que quieras conservar.']],
  ['modules.Video.TrimAsset', ['Recorta el intervalo de un vídeo que ya está disponible como archivo temporal.']],
  ['modules.Video.Reverse', ['Invierte el sentido del movimiento cambiando el orden de los fotogramas.']],
  ['modules.Video.ReverseAsset', ['Crea una versión invertida de un vídeo conservado como archivo temporal.']],
  [
    'modules.Video.FrameInterpolateAsset',
    ['Crea fotogramas intermedios en un vídeo conservado y revisa las zonas con movimiento rápido.'],
  ],
  ['modules.Video.TemporalCleanPlate', ['Usa varios fotogramas para estimar el fondo sin los objetos que se mueven.']],
  ['modules.Video.ExtendCleanPlate', ['Amplía el fondo de la toma y revisa las uniones con el encuadre original.']],
  ['modules.VideoColor.Adjust', ['Ajusta el color del vídeo. Comprueba fotogramas claros y oscuros de la misma toma.']],
  ['modules.VideoColor.LUTApprox', ['Ajusta la mezcla de color y revisa cómo cambia a lo largo del vídeo.']],
  ['modules.Audio.ProcessAudio', ['Elige la operación de sonido y escucha el resultado antes de exportar.']],
  [
    'modules.Audio.ProcessAudio/audio_trim',
    ['Recorta la grabación al intervalo elegido y comprueba los dos extremos.', 'recortar audio'],
  ],
  [
    'modules.Audio.ProcessAudio/audio_loudness_match',
    ['Iguala el volumen percibido y comprueba los picos de la grabación.', 'igualar volumen'],
  ],
  ['modules.Audio.TrimPad', ['Recorta audio o añade silencio para ajustar la grabación.']],
  ['modules.Audio.FitDuration', ['Adapta la pista a una duración concreta y comprueba el final.']],
  [
    'modules.Audio.MixLayer',
    ['Superpón una capa de sonido. Ajusta el momento de entrada y el nivel para evitar saturación.', 'mezclar audio'],
  ],
  ['modules.Audio.Join', ['Une grabaciones en el orden indicado y escucha las transiciones.']],
  ['modules.Audio.MatchLoudness', ['Ajusta la sonoridad al nivel de destino y revisa los pasajes más fuertes.']],
  [
    'modules.Primitive.ConnectedMedia',
    ['Conecta una fuente compatible para que MoDiff determine la acción adecuada a ese tipo de contenido.'],
  ],
  [
    'modules.Spandrel.Upscaler',
    ['Elige un modelo de ampliación compatible y revisa las texturas en la imagen de mayor resolución.'],
  ],
  [
    'modules.Video.UpscaleVideo',
    ['Aumenta la resolución del vídeo. Prueba un fragmento para comprobar el detalle y el uso de memoria.'],
  ],
  ['modules.Image.Preview', ['Visualiza la imagen conectada en el lienzo para revisar el resultado.']],
  [
    'modules.ModularDiffusers.LatentsPreview',
    ['Inspecciona una vista aproximada de los latentes y verifica el resultado final tras decodificar.'],
  ],
  ['modules.Audio.Preview', ['Escucha la pista de audio conectada y comprueba el nivel y la duración.']],
  ['modules.Video.Preview', ['Reproduce el vídeo para revisar el encuadre, el movimiento y las transiciones.']],
  [
    'modules.Primitive.DataViewer',
    ['Inspecciona texto, listas o datos estructurados antes de usarlos en otra etapa.', 'visor de datos'],
  ],
  [
    'modules.Image.Save',
    ['Guarda la imagen en un archivo y verifica que conserva los detalles necesarios.', 'guardar imagen'],
  ],
  [
    'modules.Audio.Export',
    ['Guarda la pista de sonido y comprueba los canales y la frecuencia de muestreo.', 'exportar audio'],
  ],
  [
    'modules.Video.Export',
    ['Exporta la secuencia de vídeo y comprueba el formato y la velocidad de fotogramas.', 'exportar vídeo'],
  ],
  ['modules.Video.ExportClip', ['Guarda el fragmento de vídeo en formato MP4 y pruébalo en un reproductor.']],
  ['modules.Video.ExportAsset', ['Guarda una copia duradera del archivo temporal de vídeo.']],
  [
    'modules.Video.ExportWithAudio',
    ['Combina vídeo y audio en un archivo. Comprueba la sincronización al principio y al final.', 'vídeo con audio'],
  ],
  [
    'modules.Primitive.ExportData',
    ['Guarda los datos en un archivo. Elige JSON para conservar los campos y las listas.'],
  ],
  [
    'modules.DiffusersImage.EncodeInputs',
    ['Prepara las instrucciones y las entradas de imagen para que el modelo pueda usarlas en el muestreo.'],
  ],
  [
    'modules.ModularDiffusers.EncodePrompt',
    ['Convierte las instrucciones en una representación compatible con el modelo de texto seleccionado.'],
  ],
  ['modules.ModularDiffusers.ImageEncode', ['Codifica los píxeles de la imagen en el espacio latente del modelo.']],
  [
    'modules.ModularDiffusers.ImageEmbeddings',
    ['Extrae rasgos visuales para guiar un modelo compatible con la imagen de referencia.'],
  ],
  [
    'modules.DiffusersVideo.EncodeInputs',
    ['Prepara las instrucciones y referencias que necesita el modelo de vídeo antes del muestreo.'],
  ],
  [
    'modules.VideoConditioning.ReferenceImages',
    ['Elige y ordena las imágenes que servirán de referencia para el vídeo.'],
  ],
  [
    'modules.DiffusersImage.OutpaintCanvas',
    ['Amplía el lienzo y prepara una máscara para generar contenido fuera de la imagen original.', 'ampliar lienzo'],
  ],
  [
    'modules.VideoConditioning.OutpaintCanvas',
    ['Extiende el encuadre del vídeo y comprueba el área nueva en varios fotogramas.'],
  ],
  ['modules.VideoConditioning.AlignMask', ['Ajusta la máscara al tamaño y la secuencia de fotogramas del vídeo.']],
  [
    'modules.VideoConditioning.ObjectMaskPropagate',
    ['Sigue una selección a lo largo del vídeo. Corrige la máscara después de cortes y obstáculos.', 'seguir objeto'],
  ],
  [
    'modules.ImageFilters.Canny',
    ['Detecta los bordes de una imagen y ajusta los umbrales para conservar solo los contornos necesarios.'],
  ],
  [
    'modules.VideoConditioning.EdgePreprocessor',
    ['Extrae contornos o un boceto de los fotogramas como guía para el modelo de vídeo.'],
  ],
  [
    'modules.VideoConditioning.ClipEdgePreprocessor',
    ['Extrae los bordes de un vídeo conservado y comprueba su estabilidad entre fotogramas.'],
  ],
  [
    'modules.DiffusersImage.PredictMap',
    ['Genera el mapa que admite el modelo de imagen y revisa su escala antes de conectarlo.'],
  ],
  [
    'modules.HuggingFaceTransformers.PredictDepth',
    ['Estima la profundidad de la escena. Revisa las unidades del modelo antes de medir distancias.'],
  ],
  [
    'modules.DiffusersImage.LayerDecompose',
    ['Separa la imagen en capas y revisa sus zonas transparentes antes de combinarlas.'],
  ],
  [
    'modules.DiffusersThreeD.GenerateRenderedArtifact',
    ['Genera varias vistas de un objeto 3D. Revisa los formatos de salida antes de exportar.'],
  ],
  ['modules.Image.Merge', ['Combina imágenes y revisa el orden de las capas y el encuadre.']],
  [
    'modules.Image.ApplyMask',
    ['Aplica la máscara a la transparencia de la imagen y comprueba qué zonas quedan visibles.'],
  ],
  [
    'modules.Video.MaskedComposite',
    ['Superpón dos vídeos usando la máscara como selección. Comprueba los bordes en movimiento.'],
  ],
  ['modules.Video.LyricOverlay', ['Superpón la letra de una canción al vídeo y sincroniza el texto con el audio.']],
  [
    'modules.ImageOperations.MaskComposite',
    ['Coloca una imagen sobre otra. La máscara indica dónde se verá la imagen de primer plano.'],
  ],
  ['modules.Video.Compose', ['Compón una secuencia con los vídeos de entrada y revisa el orden y los tiempos.']],
  ['modules.Video.Concatenate', ['Une las secuencias una tras otra y revisa los cortes.', 'unir vídeos']],
  ['modules.Video.ConcatenateAssets', ['Une archivos temporales de vídeo en el orden indicado.']],
  ['modules.Video.Crossfade', ['Crea un fundido entre vídeos y ajusta la duración de la transición.']],
  ['modules.Video.CrossfadeAssets', ['Solapa los extremos de dos vídeos conservados para crear un fundido.']],
  ['modules.Video.KeyframeChain', ['Une fragmentos que comparten fotogramas clave y revisa la continuidad.']],
  ['modules.Video.StackTile', ['Dispón varios vídeos en un mismo encuadre para verlos a la vez.']],
  ['modules.Video.StackTileAssets', ['Distribuye los archivos de vídeo conservados en un mosaico.']],
  [
    'modules.Video.MuxAudioAsset',
    ['Añade una pista de audio al vídeo conservado. Comprueba la sincronización y la duración.'],
  ],
  [
    'modules.VideoConditioning.Storyboard',
    ['Define el orden y el contenido de las tomas antes de generar la secuencia.', 'guion gráfico'],
  ],
  [
    'modules.DiffusersVideo.GenerateSequence',
    ['Genera la secuencia a partir de las tomas preparadas y revisa las transiciones.'],
  ],
  ['modules.VideoConditioning.ShotInputs', ['Obtén las entradas necesarias para trabajar con una toma del guion.']],
  ['modules.VideoConditioning.ShotPrompt', ['Prepara el texto que describe una toma concreta de la secuencia.']],
  [
    'modules.DiffusersVideo.BuildShotJobs',
    ['Prepara las tareas de generación de vídeo para cada toma y verifica sus referencias.'],
  ],
  ['modules.DiffusersVideo.PlanLongVideo', ['Divide un vídeo largo en tramos manejables y revisa la duración total.']],
  [
    'modules.Video.FirstLastSegmentBuilder',
    ['Crea segmentos con fotogramas iniciales y finales para enlazar las tomas.'],
  ],
  ['modules.WorkflowControl.AuthorShotList', ['Escribe la lista ordenada de tomas que usarás en el montaje.']],
  ['modules.Text.ProcessText', ['Elige cómo transformar texto o datos y revisa el resultado en Data Viewer.']],
  ['modules.Primitive.TextValue', ['Escribe el texto que quieras reutilizar en uno o varios nodos.']],
  ['modules.WorkflowControl.GetField', ['Indica el campo de un registro para usar su valor en otra etapa.']],
  ['modules.Primitive.ToList', ['Agrupa entradas en una lista y comprueba el orden de los elementos.']],
  ['modules.Text.TextToList', ['Divide un texto en elementos de una lista y revisa la separación.']],
  ['modules.WorkflowControl.CollectionItem', ['Elige un elemento de la colección por su posición.']],
  ['modules.WorkflowControl.CollectionBatch', ['Divide una colección ordenada en lotes de tamaño manejable.']],
  [
    'modules.WorkflowControl.CollectionFlatten',
    ['Quita un nivel de agrupación para reunir los elementos de varias listas.'],
  ],
  ['modules.WorkflowControl.FanOut', ['Distribuye los elementos de una colección para procesarlos por separado.']],
  ['modules.Image.Compare', ['Compara las dos imágenes y revisa los detalles que cambiaron.']],
  ['modules.WorkflowControl.ParameterPreset', ['Agrupa varios ajustes para volver a usarlos en otra prueba.']],
  [
    'modules.DiffusersAdapters.LoRAComparisonJobs',
    ['Prepara pruebas con distintos adaptadores o intensidades manteniendo fijas las demás condiciones.'],
  ],
  [
    'modules.WorkflowControl.ParameterMatrix',
    ['Combina valores de varios parámetros. Comprueba cuántas pruebas resultan antes de ejecutar.'],
  ],
  ['modules.WorkflowControl.SeedSequence', ['Prepara una secuencia de semillas para repetir las comparaciones.']],
  [
    'modules.Tensor.SeededGenerator',
    ['Genera números aleatorios a partir de una semilla fija para poder repetir la prueba en el mismo dispositivo.'],
  ],
  [
    'modules.ModularDiffusers.AutoModelLoader',
    ['Selecciona un componente del modelo y verifica la compatibilidad con la entrada de destino.'],
  ],
  [
    'modules.DiffusersRuntime.LoadPrequantizedDiffusersComponent',
    ['Carga un componente ya cuantizado. Comprueba el formato, el dispositivo y los paquetes necesarios.'],
  ],
  [
    'modules.DiffusersAdapters.LoRAStackMix',
    ['Combina varios LoRA compatibles. Revisa el orden y la intensidad de cada uno.'],
  ],
  [
    'modules.DiffusersImage.LoadAdapter',
    ['Carga un adaptador de imagen compatible con el modelo base y revisa su revisión.'],
  ],
  [
    'modules.DiffusersImage.ImagePromptAdapter',
    ['Configura el adaptador que usa una imagen de referencia para guiar la generación.'],
  ],
  [
    'modules.DiffusersImage.ControlComponent',
    ['Carga el componente de control correspondiente al modelo y al tipo de guía.'],
  ],
  ['modules.ModularDiffusers.Lora', ['Añade un LoRA a los componentes compatibles del modelo modular.']],
  [
    'modules.ModularDiffusers.Controlnet',
    ['Prepara un ControlNet que admita la guía estructural y el modelo elegidos.'],
  ],
  [
    'modules.ModularDiffusers.ControlnetUnion',
    ['Selecciona los tipos de control que admite el componente ControlNet Union.'],
  ],
  [
    'modules.ModularDiffusers.IPAdapter',
    ['Prepara las características de la imagen de referencia para un IP-Adapter compatible.'],
  ],
  ['modules.DiffusersAudio.LoadAdapter', ['Carga un LoRA compatible con el modelo de audio seleccionado.']],
  ['modules.DiffusersAudio.SetAdapters', ['Ajusta la mezcla y la intensidad de los adaptadores de audio activos.']],
  [
    'modules.DiffusersAudio.FuseAdapters',
    ['Integra los pesos de los adaptadores en el modelo de audio activo. Revisa la mezcla antes de aplicarla.'],
  ],
  [
    'modules.DiffusersAdapters.LoRAInspectValidate',
    ['Inspecciona los pesos y comprueba su compatibilidad con los componentes del modelo base.'],
  ],
  [
    'modules.DiffusersAdapters.LoRAHotswap',
    ['Cambia el LoRA activo por otro compatible y verifica cuál queda seleccionado.'],
  ],
  [
    'modules.DiffusersAdapters.LoRAFuseUnfuse',
    ['Integra o separa los pesos LoRA en un modelo compatible. Revisa el estado actual antes del cambio.'],
  ],
  [
    'modules.DiffusersAdapters.LoRAUnloadReset',
    ['Retira los adaptadores o restablece su estado para comparar con el modelo base.'],
  ],
  [
    'modules.DiffusersRuntime.DiffusersExecutionRecipe',
    ['Define cómo se ejecutará el modelo. Verifica los ajustes efectivos en los detalles de la tarea.'],
  ],
  [
    'modules.DiffusersRuntime.PipelineQuantizationConfigV2',
    ['Configura la cuantización del modelo. Confirma la compatibilidad de los paquetes y del dispositivo.'],
  ],
  [
    'modules.ModularDiffusers.QuantizationConfigNode',
    ['Ajusta la cuantización de un componente concreto del modelo modular.'],
  ],
  [
    'modules.ModularDiffusers.Scheduler',
    ['Elige un programador de muestreo compatible y comprueba el número de pasos.'],
  ],
  ['modules.ModularDiffusers.Guider', ['Ajusta cómo influyen las instrucciones en el muestreo del modelo.']],
  ['modules.ModularDiffusers.Layers', ['Elige las capas del modelo a las que se aplicará la configuración conectada.']],
  [
    'modules.DiffusersRuntime.ExecutionRecipePlanner',
    ['Consulta el plan de ejecución propuesto para el modelo y el equipo antes de generar.'],
  ],
  [
    'modules.DiffusersRuntime.HardwareCapabilityProbe',
    ['Revisa las capacidades detectadas en el equipo que ejecuta el modelo.', 'detectar hardware'],
  ],
  [
    'modules.DiffusersRuntime.DiffusersComponentInventory',
    ['Revisa cuánto ocupan los pesos de cada componente y reserva memoria adicional para la generación.'],
  ],
  [
    'modules.DiffusersRuntime.PipelineMemoryEstimate',
    ['Estima la memoria necesaria. Confirma el uso real después de una ejecución.'],
  ],
  [
    'modules.Tensor.AttentionArguments',
    ['Proporciona únicamente ajustes de atención compatibles con el modelo seleccionado.'],
  ],
  [
    'modules.DiffusersRuntime.ReleasePipelineMemory',
    ['Libera memoria del modelo cuando las tareas que lo utilizan hayan terminado.', 'liberar memoria'],
  ],
  [
    'modules.DiffusersRuntime.ApplyPipelineRuntimeConfig',
    ['Aplica la configuración al modelo cargado y comprueba los ajustes activos.'],
  ],
  [
    'modules.Video.CleanupAssets',
    [
      'Elimina los archivos multimedia temporales que ya no necesites. Exporta primero los resultados que quieras conservar.',
    ],
  ],
  [
    'modules.ModelArtifact.QuantizeDiffusersComponents',
    ['Crea una copia cuantizada de los componentes elegidos. Revisa el formato y el espacio disponible.'],
  ],
  [
    'modules.DiffusersAdapters.LoRAMergeArtifact',
    ['Crea una copia del modelo con los adaptadores LoRA integrados. Conserva los pesos originales.'],
  ],
  ['modules.Tensor.MultiplyTensor', ['Multiplica los valores del tensor por el factor indicado.']],
  [
    'modules.Tensor.AddTensorNoise',
    ['Añade ruido al tensor. Controla su intensidad y la semilla al comparar resultados.'],
  ],
  ['modules.Tensor.MergeTensors', ['Combina tensores compatibles y comprueba las dimensiones resultantes.']],
  [
    'modules.Tensor.AverageTensors',
    ['Calcula la media de los valores correspondientes de varios tensores compatibles.'],
  ],
]);
export function spanishAction(identity: string, operation?: string) {
  const action = actions.get(operation ? identity + '/' + operation : identity);
  if (!action) return;
  const [detail, ...aliases] = action;
  return { detail, aliases };
}
