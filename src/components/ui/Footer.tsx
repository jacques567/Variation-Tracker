import Link from 'next/link'

export default function Footer() {
  const currentYear = new Date().getFullYear()

  return (
    <footer className="mt-auto bg-gray-50 border-t border-gray-200">
      <div className="max-w-full mx-auto px-4 py-4">
        <div className="flex flex-col sm:flex-row sm:flex-wrap items-center justify-center gap-x-6 text-sm text-gray-600">
          <Link href="/about" className="flex min-h-11 items-center hover:text-gray-900 hover:underline transition-colors">
            How it works
          </Link>
          <span aria-hidden="true" className="hidden sm:inline text-gray-300">•</span>
          <Link href="/terms" className="flex min-h-11 items-center hover:text-gray-900 hover:underline transition-colors">
            Terms & Conditions
          </Link>
          <span aria-hidden="true" className="hidden sm:inline text-gray-300">•</span>
          <Link href="/privacy" className="flex min-h-11 items-center hover:text-gray-900 hover:underline transition-colors">
            Privacy Policy
          </Link>
          <span aria-hidden="true" className="hidden sm:inline text-gray-300">•</span>
          <Link href="/cookies" className="flex min-h-11 items-center hover:text-gray-900 hover:underline transition-colors">
            Cookies Policy
          </Link>
          <p className="basis-full py-2 text-center">© {currentYear} VarTracker. All rights reserved.</p>
        </div>
      </div>
    </footer>
  )
}
