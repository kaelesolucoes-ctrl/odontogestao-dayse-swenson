import { AlertTriangle } from 'lucide-react'

export function SupabaseSetupNotice() {
  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
        <div className="space-y-2">
          <p className="font-semibold">
            Falta conectar o seu projeto do Supabase
          </p>
          <p className="text-xs leading-relaxed text-amber-900">
            Para liberar o login e o banco de dados, configure as chaves do Supabase na raiz do projeto:
          </p>
          <ol className="list-decimal space-y-1 pl-4 text-xs text-amber-900">
            <li>
              Crie um projeto gratuito em <strong>supabase.com</strong>.
            </li>
            <li>
              Copie o arquivo <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">.env.example</code> para{' '}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">.env.local</code>.
            </li>
            <li>
              Cole a <strong>Project URL</strong> e a chave <strong>anon public</strong> no{' '}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">.env.local</code> e reinicie o servidor.
            </li>
            <li>
              Execute os arquivos SQL em{' '}
              <code className="rounded bg-amber-100 px-1 py-0.5 font-mono">supabase/migrations/</code> no SQL Editor.
            </li>
          </ol>
        </div>
      </div>
    </div>
  )
}
