import { ArrowLeft } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLanguage } from '../contexts/LanguageContext.jsx'

// Crop Rotation is Garvesty (NASA Space Apps 2026), its own app in apps/crop-rotation
// served at /rotation/. A frame keeps its styles and routing apart from AgroGuard's.
// Like Farm Simulation it takes the whole screen, so the thin bar on top is the way back.
// It uses public demo data, so there is no sign-in or plan gate.
function CropRotationPage() {
  const { language, t } = useLanguage()

  return (
    <div className="flex h-full flex-col bg-[#141a16]">
      <div className="flex h-9 shrink-0 items-center gap-3 border-b border-white/10 px-3 text-[13px] text-slate-300">
        <Link
          to="/dashboard"
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 font-medium text-slate-200 transition hover:bg-white/10 hover:text-white"
        >
          <ArrowLeft size={15} aria-hidden="true" />
          {t('farmSim.back')}
        </Link>
        <span className="truncate text-slate-400">{t('nav.cropRotation')}</span>
      </div>
      <iframe
        title={t('cropRotation.frameTitle')}
        src={`/rotation/${language === 'my' ? '?lang=my' : ''}`}
        allow="fullscreen"
        className="block min-h-0 w-full flex-1 border-0"
      />
    </div>
  )
}

export default CropRotationPage
