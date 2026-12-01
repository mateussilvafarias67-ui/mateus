-- Apply only after the EduConnect tables and trigger already exist.
-- Safe to run repeatedly; does not delete data or change membership policies.

REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon, authenticated;

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

REVOKE ALL PRIVILEGES ON TABLE public.users, public.tenants, public.tenant_users, public.audit_logs
    FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.users, public.tenants, public.tenant_users, public.audit_logs
    TO authenticated;

REVOKE ALL ON FUNCTION public.handle_new_auth_user()
    FROM PUBLIC, anon, authenticated;
