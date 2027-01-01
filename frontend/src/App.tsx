/** Routes and providers. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy } from 'react'
import { createBrowserRouter, Link, RouterProvider, useRouteError } from 'react-router-dom'
import { SearchX } from 'lucide-react'
import { Toaster } from 'sonner'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState } from '@/components/ui/display'
import { ConfirmProvider, TipProvider } from '@/components/ui/overlay'
import AppLayout from '@/layouts/AppLayout'
import { ApiError } from '@/lib/api'

const page = (load: () => Promise<{ default: React.ComponentType }>) => {
  const Page = lazy(load)
  return <Page />
}

function Crash() {
  const error = useRouteError()
  return (
    <ErrorState
      error={new ApiError('Trang gặp lỗi khi hiển thị.', 'render', error instanceof Error ? error.message : '')}
      onRetry={() => window.location.reload()}
    />
  )
}

const NotFound = () => (
  <EmptyState
    icon={SearchX}
    title="Không có trang này"
    action={
      <Button asChild>
        <Link to="/">Về Tổng quan</Link>
      </Button>
    }
  />
)

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    errorElement: <Crash />,
    children: [
      {
        errorElement: <Crash />,
        children: [
          { path: '/', element: page(() => import('@/pages/DashboardPage')) },
          { path: '/library', element: page(() => import('@/pages/LibraryPage')) },
          { path: '/studio/:videoId?', element: page(() => import('@/pages/StudioPage')) },
          { path: '/assistant', element: page(() => import('@/pages/AssistantPage')) },
          { path: '/research', element: page(() => import('@/pages/ResearchPage')) },
          { path: '/ideas', element: page(() => import('@/pages/IdeasPage')) },
          { path: '/facebook/:tab?', element: page(() => import('@/pages/FacebookCenter')) },
          { path: '/youtube/:tab?', element: page(() => import('@/pages/YouTubeCenter')) },
          { path: '/prompts', element: page(() => import('@/pages/PromptsPage')) },
          { path: '/revenue', element: page(() => import('@/pages/RevenuePage')) },
          { path: '/affiliate', element: page(() => import('@/pages/AffiliatePage')) },
          { path: '/calendar', element: page(() => import('@/pages/CalendarPage')) },
          { path: '/queue', element: page(() => import('@/pages/QueuePage')) },
          { path: '/accounts', element: page(() => import('@/pages/AccountsPage')) },
          { path: '/history', element: page(() => import('@/pages/HistoryPage')) },
          { path: '/analytics', element: page(() => import('@/pages/AnalyticsPage')) },
          { path: '/automation', element: page(() => import('@/pages/AutomationPage')) },
          { path: '/growth', element: page(() => import('@/pages/OperationsPage')) },
          { path: '/system', element: page(() => import('@/pages/SystemPage')) },
          { path: '/logs', element: page(() => import('@/pages/LogsPage')) },
          { path: '/settings', element: page(() => import('@/pages/SettingsPage')) },
          { path: '*', element: <NotFound /> },
        ],
      },
    ],
  },
])

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5000,
      // A clear answer from the server will not change by asking again.
      retry: (count, error) => count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
    },
  },
})

export default function App() {
  return (
    <QueryClientProvider client={client}>
      <TipProvider delayDuration={350}>
        <ConfirmProvider>
          <RouterProvider router={router} />
          <Toaster
            position="top-center"
            toastOptions={{
              classNames: {
                toast: '!font-sans !bg-panel !border !border-line !text-ink !shadow-xl',
                description: '!text-muted',
                success: '[&_svg]:!text-good',
                error: '[&_svg]:!text-bad',
              },
            }}
          />
        </ConfirmProvider>
      </TipProvider>
    </QueryClientProvider>
  )
}
