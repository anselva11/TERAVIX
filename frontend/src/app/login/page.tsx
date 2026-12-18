
"use client";

import React, { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Satellite,
  ShieldCheck,
  ArrowRight,
  Globe2,
} from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button, ErrorBanner, Input } from "@/components/ui/primitives";

const loginSchema = z.object({
  email: z.string().email("Enter a valid corporate email"),
  password: z.string().min(6, "Password must be at least 6 characters"),
});

const registerSchema = z.object({
  organization_name: z.string().min(2, "Organization name is required"),
  industry: z.string().min(2, "Industry is required"),
  full_name: z.string().min(2, "Full name is required"),
  email: z.string().email("Enter a valid corporate email"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

type LoginFormValues = z.infer<typeof loginSchema>;
type RegisterFormValues = z.infer<typeof registerSchema>;

export default function LoginPage() {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loginForm = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const registerForm = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      organization_name: "",
      industry: "Plantation & Agriculture",
      full_name: "",
      email: "",
      password: "",
    },
  });

  const handleLogin = async (values: LoginFormValues) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: values.email,
        password: values.password,
      });

      if (error) throw error;

      window.location.href = "/";
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Unable to sign in."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (values: RegisterFormValues) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      const { data, error } = await supabase.auth.signUp({
        email: values.email,
        password: values.password,
        options: {
          emailRedirectTo: "https://teravix-orena.vercel.app/",
          data: {
            full_name: values.full_name,
            organization_name: values.organization_name,
            industry: values.industry,
          },
        },
      });

      if (error) throw error;

      if (data.session) {
        window.location.href = "/";
        return;
      }

      setSuccessMsg(
        "Registration successful! Please check your email and confirm your account before signing in."
      );

      setMode("login");
      loginForm.setValue("email", values.email);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Registration failed."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#0B1424]">
      <div className="lg:col-span-6 flex flex-col justify-between p-8 lg:p-12 border-r border-[#142B45] bg-[#0B1424] text-white">
        <div>
          <img
            src="/teravix-logo.png"
            alt="TERAVIX"
            className="h-14 w-auto object-contain"
          />

          <p className="mt-4 text-xs font-semibold uppercase tracking-[0.2em] text-[#21B58A]">
            Vegetation &amp; Plantation Monitoring
          </p>

          <h1 className="mt-3 text-3xl lg:text-4xl font-semibold tracking-tight leading-tight">
            Monitor Vegetation. Understand Plantation Changes.
          </h1>

          <p className="mt-4 max-w-lg text-sm text-slate-300 leading-relaxed">
            Enterprise geospatial intelligence built for Indonesian Coconut and Coffee estates.
            Ingest Sentinel-2 Level-2A optical bands, compute cloud-masked NDVI &amp; NDMI indices,
            quantify temporal vegetation shifts, and export institutional monitoring reports.
          </p>
        </div>

        <div className="mt-10 grid sm:grid-cols-3 gap-4">
          <div className="rounded-lg border border-[#142B45] bg-[#142B45]/50 p-4">
            <Satellite className="h-5 w-5 text-[#21B58A]" />
            <p className="mt-2.5 text-xs font-semibold">Sentinel-2 L2A</p>
            <p className="mt-1 text-[11px] text-slate-400">
              10m B04/B08 &amp; 20m B11 surface reflectance with Sen2Cor SCL cloud masking.
            </p>
          </div>

          <div className="rounded-lg border border-[#142B45] bg-[#142B45]/50 p-4">
            <Globe2 className="h-5 w-5 text-[#21B58A]" />
            <p className="mt-2.5 text-xs font-semibold">PostGIS SRID 4326</p>
            <p className="mt-1 text-[11px] text-slate-400">
              Geodesic WGS84 hectare accounting and polygon boundary verification.
            </p>
          </div>

          <div className="rounded-lg border border-[#142B45] bg-[#142B45]/50 p-4">
            <ShieldCheck className="h-5 w-5 text-[#21B58A]" />
            <p className="mt-2.5 text-xs font-semibold">Multi-Tenant RLS</p>
            <p className="mt-1 text-[11px] text-slate-400">
              Strict organization isolation, RBAC permissions, and immutable audit logs.
            </p>
          </div>
        </div>
      </div>

      <div className="lg:col-span-6 flex items-center justify-center bg-[#F4F6F8] p-6 lg:p-12">
        <div className="w-full max-w-md rounded-xl border border-[#E1E6EC] bg-white p-7 shadow-sm">
          <div className="flex border-b border-[#E1E6EC] mb-6">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`flex-1 pb-3 text-sm font-semibold border-b-2 cursor-pointer ${mode === "login"
                ? "border-[#21B58A] text-[#0B1424]"
                : "border-transparent text-[#718096]"
                }`}
            >
              Sign In
            </button>

            <button
              type="button"
              onClick={() => {
                setMode("register");
                setErrorMsg(null);
                setSuccessMsg(null);
              }}
              className={`flex-1 pb-3 text-sm font-semibold border-b-2 cursor-pointer ${mode === "register"
                ? "border-[#21B58A] text-[#0B1424]"
                : "border-transparent text-[#718096]"
                }`}
            >
              Register Organization
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4">
              <ErrorBanner message={errorMsg} />
            </div>
          )}

          {successMsg && (
            <div className="mb-4 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-700">
              {successMsg}
            </div>
          )}

          {mode === "login" ? (
            <form
              onSubmit={loginForm.handleSubmit(handleLogin)}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-[#172334] mb-1">
                  Corporate Email
                </label>

                <Input
                  type="email"
                  placeholder="analyst@company.co.id"
                  {...loginForm.register("email")}
                />

                {loginForm.formState.errors.email && (
                  <p className="mt-1 text-xs text-[#D9534F]">
                    {loginForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172334] mb-1">
                  Password
                </label>

                <Input
                  type="password"
                  placeholder="••••••••"
                  {...loginForm.register("password")}
                />

                {loginForm.formState.errors.password && (
                  <p className="mt-1 text-xs text-[#D9534F]">
                    {loginForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full"
                size="lg"
                disabled={submitting}
              >
                {submitting ? "Authenticating..." : "Access Workspace"}
                <ArrowRight className="h-4 w-4" />
              </Button>
            </form>
          ) : (
            <form
              onSubmit={registerForm.handleSubmit(handleRegister)}
              className="space-y-3.5"
            >
              <div>
                <label className="block text-xs font-semibold text-[#172334] mb-1">
                  Organization Name
                </label>

                <Input
                  placeholder="PT Perkebunan Nusantara"
                  {...registerForm.register("organization_name")}
                />

                {registerForm.formState.errors.organization_name && (
                  <p className="mt-1 text-xs text-[#D9534F]">
                    {registerForm.formState.errors.organization_name.message}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172334] mb-1">
                  Industry Sector
                </label>

                <Input {...registerForm.register("industry")} />

                {registerForm.formState.errors.industry && (
                  <p className="mt-1 text-xs text-[#D9534F]">
                    {registerForm.formState.errors.industry.message}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172334] mb-1">
                  Administrator Full Name
                </label>

                <Input
                  placeholder="Budi Santoso"
                  {...registerForm.register("full_name")}
                />

                {registerForm.formState.errors.full_name && (
                  <p className="mt-1 text-xs text-[#D9534F]">
                    {registerForm.formState.errors.full_name.message}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172334] mb-1">
                  Work Email
                </label>

                <Input
                  type="email"
                  placeholder="budi@estate.co.id"
                  {...registerForm.register("email")}
                />

                {registerForm.formState.errors.email && (
                  <p className="mt-1 text-xs text-[#D9534F]">
                    {registerForm.formState.errors.email.message}
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172334] mb-1">
                  Password (min 8 chars)
                </label>

                <Input
                  type="password"
                  placeholder="••••••••"
                  {...registerForm.register("password")}
                />

                {registerForm.formState.errors.password && (
                  <p className="mt-1 text-xs text-[#D9534F]">
                    {registerForm.formState.errors.password.message}
                  </p>
                )}
              </div>

              <Button
                type="submit"
                className="w-full"
                size="lg"
                disabled={submitting}
              >
                {submitting ? "Creating Organization..." : "Create Enterprise Workspace"}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
