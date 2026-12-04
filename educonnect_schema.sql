-- EduConnect - esquema inicial para um projeto Supabase NOVO.
-- A autenticacao e as senhas ficam sob responsabilidade do Supabase Auth.
-- Nunca coloque a service_role key no navegador.

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE public.tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    nome VARCHAR(150) NOT NULL,
    cnpj VARCHAR(18) UNIQUE NOT NULL,
    plano_saas VARCHAR(50) NOT NULL DEFAULT 'BASICO',
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TYPE public.user_role AS ENUM (
    'DIRETOR',
    'SECRETARIA',
    'PROFESSOR',
    'RESPONSAVEL',
    'ALUNO'
);

CREATE TABLE public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    nome_completo VARCHAR(150) NOT NULL,
    email VARCHAR(150) UNIQUE,
    cpf VARCHAR(14) UNIQUE,
    telefone_pessoal VARCHAR(20),
    tentativas_falhas INT NOT NULL DEFAULT 0,
    bloqueado_ate TIMESTAMPTZ,
    is_super_admin BOOLEAN NOT NULL DEFAULT FALSE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.tenant_users (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    role public.user_role NOT NULL,
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tenant_id, user_id, role)
);

CREATE TABLE public.audit_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID REFERENCES public.tenants(id),
    user_id UUID REFERENCES public.users(id),
    acao VARCHAR(100) NOT NULL,
    detalhes JSONB,
    ip_origem VARCHAR(45),
    criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX tenant_users_user_id_idx ON public.tenant_users(user_id);
CREATE INDEX tenant_users_tenant_id_idx ON public.tenant_users(tenant_id);
CREATE INDEX audit_logs_tenant_criado_idx ON public.audit_logs(tenant_id, criado_em DESC);

GRANT USAGE ON SCHEMA public TO authenticated;
GRANT USAGE ON TYPE public.user_role TO authenticated;
REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    INSERT INTO public.users (id, nome_completo, email, telefone_pessoal)
    VALUES (
        NEW.id,
        COALESCE(
            NULLIF(NEW.raw_user_meta_data ->> 'nome_completo', ''),
            NULLIF(NEW.raw_user_meta_data ->> 'full_name', ''),
            NULLIF(NEW.raw_user_meta_data ->> 'name', ''),
            'Usuário EduConnect'
        ),
        NULLIF(NEW.email, ''),
        NULLIF(NEW.phone, '')
    );
    RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY users_read_own_profile
    ON public.users FOR SELECT TO authenticated
    USING (id = (SELECT auth.uid()));

CREATE POLICY tenant_users_read_own_memberships
    ON public.tenant_users FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

CREATE POLICY tenants_read_if_member
    ON public.tenants FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.tenant_users AS membership
            WHERE membership.tenant_id = tenants.id
              AND membership.user_id = (SELECT auth.uid())
              AND membership.ativo = TRUE
        )
    );

CREATE POLICY audit_logs_read_by_school_admin
    ON public.audit_logs FOR SELECT TO authenticated
    USING (
        EXISTS (
            SELECT 1
            FROM public.tenant_users AS membership
            WHERE membership.tenant_id = audit_logs.tenant_id
              AND membership.user_id = (SELECT auth.uid())
              AND membership.ativo = TRUE
              AND membership.role IN ('DIRETOR', 'SECRETARIA')
        )
    );

REVOKE ALL PRIVILEGES ON TABLE public.users, public.tenants, public.tenant_users, public.audit_logs FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.users, public.tenants, public.tenant_users, public.audit_logs TO authenticated;

-- Não há tabelas acadêmicas ou financeiras neste esquema inicial.
-- O vínculo de escola/perfil deve ser provisionado por uma operação administrativa confiável.
