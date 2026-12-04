-- Permite cadastro por telefone em projetos que já executaram educonnect_schema.sql.
-- Execute uma única vez no SQL Editor do Supabase.

BEGIN;

ALTER TABLE public.users
    ALTER COLUMN email DROP NOT NULL;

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

REVOKE ALL ON FUNCTION public.handle_new_auth_user() FROM PUBLIC, anon, authenticated;

COMMIT;
