// Configuración de Vercel compartida por dos proyectos que compilan desde la raíz del repositorio:
// - «librovivo-trabajador» (LV_VERCEL_PROYECTO=trabajador): solo el daemon del trabajador (Vercel Daemons, beta).
// - «web»: sin cambios; usa la configuración de su propio proyecto (Next.js).
const esTrabajador = process.env.LV_VERCEL_PROYECTO === "trabajador";

export const config = esTrabajador
  ? {
      framework: null,
      installCommand: 'echo "El trabajador se instala dentro de su imagen"',
      buildCommand:
        "node -e \"require('fs').mkdirSync('estado-trabajador',{recursive:true});require('fs').writeFileSync('estado-trabajador/index.html','Libro Vivo: trabajador')\"",
      outputDirectory: "estado-trabajador",
      daemons: {
        worker: {
          root: ".",
          entrypoint: "apps/worker/Dockerfile",
          instances: { iad1: 1 },
          resources: { requests: { memory: "1Gi" } },
          terminationGracePeriodSeconds: 60,
        },
      },
    }
  : {};
