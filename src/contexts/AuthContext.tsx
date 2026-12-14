import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { clearReadCachesIfSafe } from '@/lib/offlineDb'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import type { Clinic, Profile } from '@/types/database'

interface AuthContextValue {
  session: Session | null
  user: User | null
  profile: Profile | null
  clinic: Clinic | null
  isLoading: boolean
  profileError: string | null
  signIn: (email: string, password: string) => Promise<{ error: string | null }>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [clinic, setClinic] = useState<Clinic | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(isSupabaseConfigured)
  const [profileError, setProfileError] = useState<string | null>(null)

  const loadUserContext = useCallback(async (activeSession: Session | null) => {
    setSession(activeSession)
    setUser(activeSession?.user ?? null)

    if (!activeSession?.user || !supabase) {
      setProfile(null)
      setClinic(null)
      setProfileError(null)
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setProfileError(null)

    try {
      const { data: profileData, error: profileErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', activeSession.user.id)
        .maybeSingle<Profile>()

      if (profileErr) {
        setProfile(null)
        setClinic(null)
        const details = [profileErr.code, profileErr.message]
          .filter(Boolean)
          .join(': ')
        setProfileError(
          `Não foi possível carregar seu perfil (${details || 'erro desconhecido'}). Verifique se os scripts SQL (inclusive os GRANTS de permissão) foram executados no Supabase.`,
        )
        return
      }

      if (!profileData) {
        setProfile(null)
        setClinic(null)
        setProfileError(
          'Usuário autenticado, mas sem perfil vinculado à clínica. Execute o script 002_seed_primeira_clinica.sql ou peça ao Administrador.',
        )
        return
      }

      if (!profileData.is_active) {
        setProfile(null)
        setClinic(null)
        setProfileError(
          'Sua conta está desativada no momento. Procure o Administrador do consultório.',
        )
        return
      }

      const { data: clinicData, error: clinicErr } = await supabase
        .from('clinics')
        .select('*')
        .eq('id', profileData.clinic_id)
        .maybeSingle<Clinic>()

      if (clinicErr || !clinicData) {
        setProfile(null)
        setClinic(null)
        const details = [clinicErr?.code, clinicErr?.message]
          .filter(Boolean)
          .join(': ')
        setProfileError(
          `Não foi possível carregar os dados da clínica vinculada${details ? ` (${details})` : ''}.`,
        )
        return
      }

      setProfile({
        ...profileData,
        commission_rate: Number(profileData.commission_rate ?? 0),
      })
      setClinic(clinicData)
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) {
      setIsLoading(false)
      return
    }

    let isMounted = true

    supabase.auth.getSession().then(({ data }) => {
      if (isMounted) {
        void loadUserContext(data.session)
      }
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setTimeout(() => {
        if (isMounted) {
          void loadUserContext(nextSession)
        }
      }, 0)
    })

    return () => {
      isMounted = false
      subscription.unsubscribe()
    }
  }, [loadUserContext])

  const signIn = useCallback(async (email: string, password: string) => {
    if (!supabase) {
      return { error: 'Supabase não configurado no arquivo .env.local.' }
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    })

    if (error) {
      if (error.message.toLowerCase().includes('invalid login credentials')) {
        return { error: 'E-mail ou senha incorretos.' }
      }
      return { error: error.message }
    }

    return { error: null }
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) return
    await supabase.auth.signOut()
    await clearReadCachesIfSafe()
    setSession(null)
    setUser(null)
    setProfile(null)
    setClinic(null)
    setProfileError(null)
  }, [])

  const refreshProfile = useCallback(async () => {
    await loadUserContext(session)
  }, [loadUserContext, session])

  return (
    <AuthContext.Provider
      value={{
        session,
        user,
        profile,
        clinic,
        isLoading,
        profileError,
        signIn,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth deve ser usado dentro de AuthProvider')
  }
  return ctx
}
