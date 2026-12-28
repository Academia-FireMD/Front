Las pruebas privadas de estudio usan material externo al repositorio. Para el
recorrido R12, además de `ESTUDIO_QA_SOURCES` (fuentes privadas de R07 y
Psicotécnicos), configura `ESTUDIO_QA_R12_HTML` con la ruta absoluta al HTML de
Estatutos generado por el renderer de Server. No se incorpora ese HTML al
repositorio ni al bundle. La configuración `playwright.estudio.config.ts`
utiliza un servidor Angular local y las pruebas interceptan las API; la
integración con Server requiere una ejecución adicional contra su instancia QA.
Las capturas se escriben en la carpeta indicada por `ESTUDIO_QA_CAPTURAS`;
si no se define, Playwright usa el directorio de resultados de cada prueba.
