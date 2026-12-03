import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: { absolute: 'Política de privacidad | Aguas Mornas Analytics' },
  description: 'Uso de los datos del Perfil de Negocio de Google en Aguas Mornas Analytics.',
};

export default function PrivacyPage() {
  return (
    <main lang="es-AR" className="mx-auto max-w-2xl space-y-8 px-6 py-12 text-base leading-relaxed">
      <header className="space-y-3">
        <h1 className="text-3xl font-semibold">Aguas Mornas Analytics</h1>
        <p>
          Panel privado de Cabañas Aguas Mornas que muestra métricas del sitio web y del Perfil de
          Negocio de Google.
        </p>
        <p className="flex flex-wrap gap-x-6 gap-y-2">
          <Link className="underline underline-offset-2" href="/login">
            Iniciar sesión
          </Link>
          <a className="underline underline-offset-2" href="#privacidad">
            Política de privacidad
          </a>
        </p>
      </header>

      <article aria-labelledby="privacidad" className="space-y-6">
        <h2 id="privacidad" className="text-2xl font-semibold">
          Política de privacidad
        </h2>
        <section aria-labelledby="datos-de-google" className="space-y-2">
          <h3 id="datos-de-google" className="text-xl font-semibold">
            Datos que consultamos y para qué
          </h3>
          <p>
            Consultamos métricas agregadas de la ficha configurada de Cabañas Aguas Mornas, como
            vistas en la Búsqueda y en Maps, clics al sitio web, clics para llamar y solicitudes de
            indicaciones. Usamos el permiso de Google <code>business.manage</code> únicamente para
            consultar esas métricas y mostrarlas en el informe.
          </p>
        </section>

        <section aria-labelledby="almacenamiento-y-acceso" className="space-y-2">
          <h3 id="almacenamiento-y-acceso" className="text-xl font-semibold">
            Almacenamiento y acceso
          </h3>
          <p>
            El informe es accesible únicamente para las personas que iniciaron sesión y tienen
            permiso para ver los datos del sitio de Aguas Mornas en Umami. Procesamos las respuestas
            de la API de Google para mostrar el informe sin guardarlas en la base de datos.
          </p>
          <p>
            El token de renovación de OAuth se guarda como secreto en el servidor y se usa para
            renovar la autorización de la aplicación cuando se consulta el informe.
          </p>
        </section>

        <section aria-labelledby="revocacion-y-contacto" className="space-y-2">
          <h3 id="revocacion-y-contacto" className="text-xl font-semibold">
            Revocación y contacto
          </h3>
          <p>
            Podés retirar el acceso de Aguas Mornas Analytics desde las{' '}
            <a
              className="underline underline-offset-2"
              href="https://myaccount.google.com/connections"
            >
              conexiones de tu Cuenta de Google
            </a>
            .
          </p>
          <p>
            Para consultas sobre el uso de estos datos, escribinos a{' '}
            <a
              className="underline underline-offset-2 wrap-anywhere"
              href="mailto:aguasmornas_minaclavero@yahoo.com.ar"
            >
              aguasmornas_minaclavero@yahoo.com.ar
            </a>
            .
          </p>
        </section>
      </article>
    </main>
  );
}
