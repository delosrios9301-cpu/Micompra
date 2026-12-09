# Mi Compra 2.2.0 · Mercado claro

- Navegación clara en móvil y dos columnas en los paneles que se benefician de pantalla amplia. Comparación de precios pagados en Inicio; no consulta tiendas externas ni equipara unidades distintas.
- Fotos de referencia ligeras, locales y automáticas en listas, compras, inventario y catálogo. No se guardan identificadores de imagen en los datos. Al no reconocer el producto, se muestra un icono neutro.
- Las opciones de pago e inventario del borrador se conservan en el dispositivo. Se aplican al confirmar la compra en Firebase, no al cambiar la vista.
- Las cantidades se agregan al inventario solo con unidad y producto compatibles. La confirmación parte del estado más reciente. Se conservan cantidades históricas y no se reajustan vínculos antiguos incoherentes sin revisión.
- Archivar establecimientos conserva sus compras y recibos. Se pueden reactivar.
- No se realiza una migración de datos ni un cambio de reglas de acceso. El flujo actual publica únicamente Hosting en Firebase.

## Comprobación

Ejecutar `npm test`, el flujo de reglas con el emulador Firestore y la compilación de Hosting. El test de dos cuentas comprueba un precio editado desde otra sesión, un registro único y unidades conservadas. Los ejemplos de prueba no son datos reales.
