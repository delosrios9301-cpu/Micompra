# Aviso de actualización para el APK de Mi Compra

La consulta solo se habilita en la aplicación nativa de Android, leyendo el ID y el código de versión reales instalados. No bloquea el inicio. Si falta el manifiesto, falla la conexión o no coincide la aplicación, no ofrece un APK ni afirma que la app está actualizada.

Para activar un canal compatible, confirmar primero el package ID y la identidad de firma del APK instalado, firmar el siguiente APK con la misma identidad válida, subirlo con un código mayor y probar su instalación encima de la versión anterior con datos de prueba. Después de verificar la descarga, se puede publicar un JSON en `public/updates/android/latest.json` con `appId`, `versionCode`, `versionName`, `apkUrl` (ruta APK del repositorio oficial) y `sha256`. No se publica el archivo de ejemplo ni se anuncia una descarga hasta que esas pruebas pasen. El usuario decide si abre la descarga; Android confirma la instalación.

Los cambios de Hosting por sí solos no actualizan una APK con el sitio empaquetado. No se cambian los datos de Firebase, sus permisos ni la identidad de la PWA.
