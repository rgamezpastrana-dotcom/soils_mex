import { X } from 'lucide-react';

interface MethodologyModalProps {
  open: boolean;
  onClose: () => void;
}

export function MethodologyModal({ open, onClose }: MethodologyModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-slate-900/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="methodology-title"
    >
      <div className="bg-white border border-slate-200 rounded-lg max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden shadow-lg">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200">
          <h2 id="methodology-title" className="text-base font-semibold text-slate-900">
            Fuente de datos CONABIO y metodología USDA
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-md cursor-pointer"
            aria-label="Cerrar metodología"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="px-6 py-5 overflow-y-auto space-y-5 text-sm text-slate-700 leading-relaxed">
          <section className="space-y-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              1. Geoportal de la CONABIO — Mapeo Digital de Suelos
            </h3>
            <p>
              Cada consulta se realiza en tiempo real sobre el servidor OGC WMS del{' '}
              <strong>
                Geoportal del Sistema Nacional de Información sobre Biodiversidad (SNIB) de la
                CONABIO
              </strong>{' '}
              mediante peticiones <span className="font-mono text-xs">GetFeatureInfo</span> y{' '}
              <span className="font-mono text-xs">GetMap</span> en coordenadas geográficas WGS84
              (EPSG:4326).
            </p>
            <p>
              Los porcentajes de fracción fina del suelo proceden del acervo{' '}
              <strong>Edafología &gt; Mapeo digital de suelos &gt; Propiedades del suelo (1000 m)</strong>
              , cubriendo seis intervalos estándar de profundidad: 0–5, 5–15, 15–30, 30–60, 60–90 y
              90–200 cm:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 font-mono text-xs bg-slate-50 border border-slate-200 rounded p-3">
              <div>
                <div className="font-semibold text-[#92400E]">Arcilla</div>
                <div className="text-slate-600">cnb:cly_*_pgw</div>
              </div>
              <div>
                <div className="font-semibold text-[#0F766E]">Limo</div>
                <div className="text-slate-600">cnb:slt_*_pgw</div>
              </div>
              <div>
                <div className="font-semibold text-[#A16207]">Arena</div>
                <div className="text-slate-600">cnb:snd_*_pgw</div>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Adicionalmente se consulta la capa vectorial{' '}
              <span className="font-mono">cnb:eda251mgw</span> (Edafología INEGI / INIFAP / CONABIO)
              para identificar el grupo de suelo dominante y sus fases físicas y químicas.
            </p>
          </section>

          <section className="space-y-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              2. Triángulo de Texturas USDA (NRCS)
            </h3>
            <p>
              Las fracciones granulométricas (arena: 0.05–2.0 mm, limo: 0.002–0.05 mm, arcilla:
              &lt; 0.002 mm) se proyectan en coordenadas baricéntricas sobre un triángulo equilátero
              donde los tres componentes suman 100%. La clasificación automática evalúa los límites
              geométricos oficiales de las 12 clases texturales del Departamento de Agricultura de los
              Estados Unidos (USDA NRCS).
            </p>
          </section>

          <section className="space-y-1.5 pt-2 border-t border-slate-200 text-xs text-slate-500">
            <p>
              <strong>Créditos:</strong> R. Gámez-Pastrana • Universidad Veracruzana.
            </p>
            <p>
              <strong>Atribución de datos:</strong> Comisión Nacional para el Conocimiento y Uso de
              la Biodiversidad (CONABIO). Datos de acceso abierto para fines académicos, técnicos y
              no lucrativos bajo licencia Creative Commons (CC BY-NC).
            </p>
          </section>
        </div>

        <div className="px-6 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
