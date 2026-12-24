// Cómo se usa AssetControl, pantalla por pantalla. Tavo lo consulta con la herramienta
// guia_de_uso: así explica con los nombres reales de los menús y botones, sin inventarlos.
// Si cambia una pantalla, se actualiza aquí.

export const TEMAS = [
  'menu',
  'registrar_activo',
  'editar_mover_baja',
  'buscar_y_exportar',
  'por_completar',
  'contar',
  'sesiones_e_informes',
  'discrepancias',
  'valor_y_depreciacion',
  'mantenimientos',
  'danos',
  'ubicaciones_y_categorias',
  'usuarios',
  'empresa',
  'copias',
  'memoria_de_tavo',
] as const

export type Tema = (typeof TEMAS)[number]

export const GUIA: Record<Tema, string> = {
  menu:
    'El menú lateral tiene cinco secciones que se abren y se cierran. General: Inicio (resumen del día). Inventario: Activos, Registrar activo y, solo administrador, Por completar, Mantenimientos, Daños reportados, Ubicaciones y Categorías. Conteo: Sesiones y Discrepancias; el equipo de conteo además tiene Contar. Finanzas: Valor actual (solo administrador). Ajustes, solo administrador: Usuarios, Empresa y Copias de seguridad. Arriba está el buscador (Ctrl K) para ir a un activo por código o nombre.',
  registrar_activo:
    'Inventario › Registrar activo. Se escribe el código del sticker (o se escanea con la cámara), el nombre, la categoría, la ubicación y, si se sabe, precio, fecha de compra, marca, modelo y serial. «Copiar de un parecido» trae el nombre y la categoría de otro activo. Si el código se parece a uno que ya existe, la pantalla lo avisa antes de crear un duplicado.',
  editar_mover_baja:
    'En Activos se abre la ficha del activo. Ahí: «Editar» cambia nombre, categoría, precio, fecha, marca, modelo, serial y vida útil; «Mover» lo pasa a otra sala o box; «Dar de baja» lo retira (queda en el historial y se puede reactivar); En «Más» están «Enviar a reparación» y «Dar de baja». Mover, dar de baja y cambiar el precio son del administrador. Cada cambio queda en el historial de la ficha.',
  buscar_y_exportar:
    'Activos muestra la lista con búsqueda, filtros por estado, categoría y ubicación, y orden. El botón «Exportar» descarga en Excel la lista tal como está filtrada (solo administrador, porque lleva precios). El informe de un conteo cerrado se descarga en Excel o PDF desde su informe, en Sesiones.',
  por_completar:
    'Inventario › Por completar (solo administrador): pestañas Precio, Fecha de compra, Serial, Marca y Foto con los activos a los que les falta ese dato. Se completa en la misma fila (la fecha con calendario) o se eligen varios y se pone el mismo valor a todos. Serial y marca admiten «No aplica». La foto se toma desde la ficha.',
  contar:
    'Para contar hay una sesión de conteo abierta (la abre un administrador en Sesiones). Quien cuenta elige la sala o box donde está, escanea el sticker de cada activo con la cámara o lo escribe, y confirma el estado físico (con foto si hace falta). Si un activo aparece en otra ubicación, queda como discrepancia. En el computador se puede contar con lector USB desde la lista del lugar.',
  sesiones_e_informes:
    'Conteo › Sesiones: el administrador abre una sesión de conteo con nombre y fecha de corte, sigue el avance y la cierra con «Cerrar sesión». Al cerrar, el informe queda congelado: valor encontrado, no encontrado y registrado, desglose por categoría y ubicación, y la lista de no encontrados. Desde el informe se usa «Exportar Excel» o «Exportar PDF».',
  discrepancias:
    'Conteo › Discrepancias: activos que en un conteo se vieron en una ubicación distinta a la registrada. El administrador decide: «Aplicar» mueve el activo a donde se vio y «Descartar» lo deja donde estaba; se pueden elegir varias a la vez.',
  valor_y_depreciacion:
    'Finanzas › Valor actual (solo administrador): el valor del inventario hoy por precio de compra, desglosado por categoría y ubicación. Si una categoría o un activo tiene vida útil configurada, la ficha y el valor muestran además una depreciación de referencia (no es la contabilidad oficial). La vida útil se configura en Categorías y, como excepción, en la ficha.',
  mantenimientos:
    'Inventario › Mantenimientos (solo administrador): pestañas Vencidos, Próximos 30 días, Al día y Sin programar. «Programar» fija cada cuánto toca un mantenimiento o una calibración; «Registrar» anota una visita hecha, con soporte en PDF o foto si se tiene. También se hace desde la ficha de cada activo.',
  danos:
    'Cualquiera reporta un daño desde la ficha del activo con «Reportar un daño» (o pidiéndoselo a Tavo). El administrador los ve en Inventario › Daños reportados y los marca como resueltos o descartados, con una respuesta.',
  ubicaciones_y_categorias:
    'Inventario › Ubicaciones (solo administrador): sedes, y dentro salas y boxes; se crean con «Nueva sede» y el menú ⋯ de cada una, y se pueden desactivar. Inventario › Categorías: se crean, se renombran y se les pone vida útil para la depreciación.',
  usuarios:
    'Ajustes › Usuarios (solo administrador): «Invitar» genera un enlace para que la persona cree su cuenta como administrador o contador. En cada fila: «Hacer administrador» o «Pasar a contador», y «Desactivar» o «Reactivar».',
  empresa: 'Ajustes › Empresa (solo administrador): nombre, NIT, dirección, teléfono, correo y logo de la empresa. Salen en los informes exportados.',
  copias:
    'Ajustes › Copias de seguridad (solo administrador): copias automáticas diarias o semanales, cuántas conservar, «Hacer una copia ahora» y descargar cada copia. Conviene guardar una descargada fuera del sistema.',
  memoria_de_tavo:
    'Tavo recuerda notas que la persona confirma con «Recordar» (apodos de equipos, preferencias). Se ven y se borran en «Memoria», arriba en la ventana del chat. Las de la empresa las guarda un administrador; las personales, cada quien.',
}
