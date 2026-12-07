import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { getRuntimeConfig } from '../config/runtime-config';
import { fetchComErroDePermissao } from '@/lib/erroDePermissao';
import { descartarSessaoNoEnderecoDaEmpresa } from '@/lib/seguranca/origemDoCliente';

export class SafeSupabaseClientFactory {
  private static instance: SupabaseClient | null = null;

  static getInstance(): SupabaseClient {
    if (this.instance) return this.instance;
    
    const config = getRuntimeConfig();
    
    // Ensure only one client exists with strict persistence settings
    this.instance = createClient(config.supabaseUrl, config.supabaseAnonKey, {
      auth: {
        // No endereço de uma empresa roda script dela: nenhum login é guardado ali.
        persistSession: !descartarSessaoNoEnderecoDaEmpresa(),
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'enterprise-auth-v1',
        flowType: 'pkce',
      },
      global: {
        fetch: fetchComErroDePermissao(),
        headers: { 
          'x-client-info': 'leadflow-enterprise-singleton',
        },
      },
    });

    console.info('[Supabase] Singleton instance established');
    return this.instance;
  }

  // Kept for backward compatibility with existing code
  static getInstanceSync(): SupabaseClient {
    return this.getInstance();
  }
}
