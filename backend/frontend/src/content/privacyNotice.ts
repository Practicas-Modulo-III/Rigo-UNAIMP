export const PRIVACY_POLICY = {
  institution: 'Universidad Nacional de Arte "Ignacio Merino" de Piura',
  sections: [
    {
      title: 'Quién administra la información',
      body: 'La información se trata para atender consultas bibliográficas, mostrar materiales pertinentes y mantener la seguridad y el funcionamiento del servicio.',
    },
    {
      title: 'Qué información se procesa y para qué',
      body: 'RIGO procesa el texto de la pregunta y los filtros elegidos para localizar material bibliográfico y generar una respuesta. La pregunta y los fragmentos pertinentes del catálogo se envían temporalmente al proveedor de lenguaje Groq cuando el backend opera en modo cloud. En modo local se procesan mediante Ollama en el servidor configurado. El chat del navegador se mantiene en memoria de esa pestaña y no se guarda como historial en la base de datos de RIGO.',
    },
    {
      title: 'Métricas, seguridad y valoraciones',
      body: 'Para medir el funcionamiento, RIGO guarda en la base de datos del sistema la categoría consultada, el tiempo de respuesta y la fecha durante un máximo de 90 días. Para limitar abusos, la dirección IP se utiliza temporalmente en memoria del servidor y se descarta al vencer la ventana de control (hasta 15 minutos); no se incorpora a la base de datos de consultas. Si envías una valoración, se guardan la puntuación, un identificador técnico del mensaje, los códigos de catálogo citados y el comentario opcional. El personal administrador puede revisar estas valoraciones para mejorar el catálogo y las respuestas. Las valoraciones y comentarios se eliminan automáticamente a los 180 días. Evita incluir nombres, datos de contacto u otra información personal en comentarios.',
    },
    {
      title: 'Servicios y almacenamiento',
      body: 'El sitio web se entrega mediante Vercel y el backend, el catálogo y sus bases de datos se alojan en Oracle Cloud en el despliegue actual. Cuando el modo cloud está activo, Groq recibe la pregunta y el contexto bibliográfico necesario para redactar la respuesta. RIGO no controla los registros técnicos ni los plazos de conservación que cada proveedor aplique; consulta sus políticas y confirma las condiciones de transferencia internacional con la Universidad. Las preferencias visuales y la disposición local del croquis pueden guardarse en el almacenamiento del navegador.',
    },
    {
      title: 'Derechos y consultas',
      body: 'Puedes solicitar información sobre el tratamiento y ejercer los derechos de acceso, rectificación, cancelación o supresión y oposición que correspondan conforme a la Ley N.º 29733 y su reglamento vigente. La Universidad verificará la identidad de quien presente una solicitud cuando sea necesario.',
    },
  ],
} as const;
