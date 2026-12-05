import { ProjectTemplate } from '../models/estimator.models';

export const PROJECT_TEMPLATES: ProjectTemplate[] = [
  {
    id: 'tpl-angular-web',
    name: 'Angular Web Application',
    projectType: 'Angular Web Application',
    complexity: 'Medium',
    description: 'Standalone Angular SPA with RBAC authentication, CRUD modules, dashboard analytics, and Excel/PDF export.',
    icon: 'pi-desktop',
    defaultNotes:
      'Build an Angular 21 enterprise web application with standalone components, role-based access control, requirement management forms with approval workflows, analytics dashboard with filters, email notifications, and Excel/PDF reporting.',
    starterFeatures: [
      {
        name: 'User Authentication (Login, RBAC)',
        complexity: 'Medium',
        reason: 'Standard auth with roles and access control',
        profile: { screens: 2, apiCount: 4, hasRbac: true, hasHighSecurity: true },
      },
      {
        name: 'Requirement Management',
        complexity: 'High',
        reason: 'Multiple forms, status workflows and approvals',
        profile: { screens: 4, apiCount: 7, hasFileUpload: true, hasRbac: true },
      },
      {
        name: 'Project Tracking & Dashboard',
        complexity: 'Medium',
        reason: 'Interactive dashboard, charts and filters',
        profile: { screens: 2, apiCount: 5, hasReporting: true, hasPerformanceReq: true },
      },
      {
        name: 'Email Notifications',
        complexity: 'Low',
        reason: 'Email templates and notification trigger integration',
        profile: { screens: 1, apiCount: 2, hasThirdParty: true },
      },
      {
        name: 'Reports & Export (Excel/PDF)',
        complexity: 'Medium',
        reason: 'Generate and download formatted reports',
        profile: { screens: 1, apiCount: 3, hasReporting: true },
      },
      {
        name: 'UI Enhancements & Responsive',
        complexity: 'Low',
        reason: 'Responsive layout and accessibility updates',
        profile: { screens: 2, apiCount: 0, reusableComponents: true },
      },
    ],
  },
  {
    id: 'tpl-react-web',
    name: 'React Web Application',
    projectType: 'React Web Application',
    complexity: 'Medium',
    description: 'Modern React TypeScript frontend with state management, API client, auth, and responsive UI components.',
    icon: 'pi-code',
    defaultNotes:
      'Develop a React TypeScript web app with OAuth/JWT login, modular component library, searchable data grids, REST API integration, form validation, and responsive design.',
    starterFeatures: [
      {
        name: 'Authentication & Session Flow',
        complexity: 'Medium',
        reason: 'JWT/OAuth login, guards and token refresh',
        profile: { screens: 2, apiCount: 3, hasRbac: true, hasHighSecurity: true },
      },
      {
        name: 'Design System & Reusable Components',
        complexity: 'Medium',
        reason: 'Shared UI primitives, tables, modals and forms',
        profile: { screens: 2, apiCount: 0, reusableComponents: true },
      },
      {
        name: 'Core Workspace & Data Tables',
        complexity: 'High',
        reason: 'Server-side pagination, filtering, sorting and inline edits',
        profile: { screens: 3, apiCount: 6, hasPerformanceReq: true },
      },
      {
        name: 'Notifications & Activity Feed',
        complexity: 'Low',
        reason: 'Real-time toasts and user activity timeline',
        profile: { screens: 1, apiCount: 2 },
      },
    ],
  },
  {
    id: 'tpl-fullstack',
    name: 'Full-Stack Application',
    projectType: 'Full-Stack Application',
    complexity: 'High',
    description: 'End-to-end frontend, backend REST APIs, relational database schema, auth, and CI/CD deployment.',
    icon: 'pi-server',
    defaultNotes:
      'Full-stack software platform including Angular/React UI, .NET/FastAPI backend services, SQL/PostgreSQL database migrations, RBAC security, audit logging, file storage, and cloud deployment.',
    starterFeatures: [
      {
        name: 'Identity, Auth & RBAC APIs',
        complexity: 'High',
        reason: 'JWT auth, refresh tokens, roles and permission middleware',
        profile: { screens: 2, apiCount: 6, hasRbac: true, hasHighSecurity: true },
      },
      {
        name: 'Core Domain CRUD & Database Schema',
        complexity: 'High',
        reason: 'Relational entities, migrations, indexing and validation',
        profile: { screens: 4, apiCount: 10, hasPerformanceReq: true },
      },
      {
        name: 'File Storage & Document Processing',
        complexity: 'Medium',
        reason: 'Secure upload, MIME validation and cloud blob storage',
        profile: { screens: 1, apiCount: 4, hasFileUpload: true, hasThirdParty: true },
      },
      {
        name: 'Analytics Dashboard & Reporting',
        complexity: 'Medium',
        reason: 'Aggregated KPI queries, charts and Excel export',
        profile: { screens: 2, apiCount: 4, hasReporting: true },
      },
      {
        name: 'CI/CD Pipeline & Deployment Setup',
        complexity: 'Low',
        reason: 'Environment configs, health checks and production deploy',
        profile: { screens: 0, apiCount: 1, hasHighSecurity: true },
      },
    ],
  },
  {
    id: 'tpl-admin-dashboard',
    name: 'Admin Dashboard',
    projectType: 'Admin Dashboard',
    complexity: 'Medium',
    description: 'Internal operations console with user management, role permissions, audit logs, and KPI widgets.',
    icon: 'pi-th-large',
    defaultNotes:
      'Create an admin dashboard for managing users, roles, audit trails, system configuration, and real-time operational KPIs with CSV/Excel export.',
    starterFeatures: [
      {
        name: 'Admin Auth & Role Matrix',
        complexity: 'Medium',
        reason: 'Granular RBAC permissions and route protection',
        profile: { screens: 2, apiCount: 4, hasRbac: true, hasHighSecurity: true },
      },
      {
        name: 'KPI Overview & Charts',
        complexity: 'Medium',
        reason: 'Summary cards, trend graphs and date-range filters',
        profile: { screens: 1, apiCount: 4, hasReporting: true },
      },
      {
        name: 'User & Organization Management',
        complexity: 'High',
        reason: 'Searchable directory, bulk actions and invite workflows',
        profile: { screens: 3, apiCount: 7, hasRbac: true },
      },
      {
        name: 'Audit Logs & Export',
        complexity: 'Low',
        reason: 'Filterable audit trail with CSV/Excel download',
        profile: { screens: 1, apiCount: 2, hasReporting: true },
      },
    ],
  },
  {
    id: 'tpl-ecommerce',
    name: 'E-commerce Application',
    projectType: 'E-commerce Application',
    complexity: 'High',
    description: 'Storefront catalog, cart, checkout with payment gateway, order tracking, and inventory admin.',
    icon: 'pi-shopping-cart',
    defaultNotes:
      'Build an e-commerce platform with product catalog, faceted search, shopping cart, Stripe/Razorpay checkout integration, order history, email invoices, and inventory management.',
    starterFeatures: [
      {
        name: 'Product Catalog & Search Filters',
        complexity: 'Medium',
        reason: 'Categories, faceted search, sorting and product detail pages',
        profile: { screens: 3, apiCount: 5, hasPerformanceReq: true },
      },
      {
        name: 'Cart & Checkout Flow',
        complexity: 'High',
        reason: 'Cart persistence, shipping calculation, coupons and tax',
        profile: { screens: 3, apiCount: 6, hasHighSecurity: true },
      },
      {
        name: 'Payment Gateway Integration',
        complexity: 'High',
        reason: 'Third-party payment SDK, webhooks and refund handling',
        profile: { screens: 1, apiCount: 5, hasThirdParty: true, hasHighSecurity: true },
      },
      {
        name: 'Order Tracking & Invoices',
        complexity: 'Medium',
        reason: 'Order lifecycle status updates and downloadable PDF invoices',
        profile: { screens: 2, apiCount: 4, hasReporting: true },
      },
    ],
  },
  {
    id: 'tpl-api-dev',
    name: 'API Development',
    projectType: 'API Development',
    complexity: 'Medium',
    description: 'Scalable RESTful / OpenAPI microservice with authentication, validation, rate limiting, and automated tests.',
    icon: 'pi-sitemap',
    defaultNotes:
      'Design and implement a production REST API service with OpenAPI/Swagger docs, JWT authentication, DTO validation, database repositories, caching, structured logging, and integration tests.',
    starterFeatures: [
      {
        name: 'API Architecture, Auth & Middleware',
        complexity: 'Medium',
        reason: 'JWT auth, rate limiting, CORS and error envelope middleware',
        profile: { screens: 0, apiCount: 4, hasHighSecurity: true, hasRbac: true },
      },
      {
        name: 'Core Resource Endpoints & Validation',
        complexity: 'High',
        reason: 'CRUD endpoints, DTO schemas and business rules',
        profile: { screens: 0, apiCount: 10, hasPerformanceReq: true },
      },
      {
        name: 'External Service & Webhook Integrations',
        complexity: 'Medium',
        reason: 'Resilient HTTP clients, retries and webhook verification',
        profile: { screens: 0, apiCount: 4, hasThirdParty: true },
      },
      {
        name: 'OpenAPI Docs & Integration Test Suite',
        complexity: 'Low',
        reason: 'Swagger specs and automated API contract tests',
        profile: { screens: 0, apiCount: 2, reusableComponents: true },
      },
    ],
  },
  {
    id: 'tpl-mobile-app',
    name: 'Mobile Application',
    projectType: 'Mobile Application',
    complexity: 'High',
    description: 'Cross-platform mobile app with onboarding, offline sync, push notifications, and store release.',
    icon: 'pi-mobile',
    defaultNotes:
      'Build a cross-platform mobile application featuring biometric/OTP login, home feed, offline data caching, push notifications, camera/file upload, and App Store/Play Store release setup.',
    starterFeatures: [
      {
        name: 'Onboarding, OTP & Biometric Auth',
        complexity: 'Medium',
        reason: 'Secure token storage, OTP verification and biometric unlock',
        profile: { screens: 3, apiCount: 3, hasHighSecurity: true },
      },
      {
        name: 'Core Screens & Offline Sync',
        complexity: 'High',
        reason: 'Local storage cache, conflict resolution and smooth navigation',
        profile: { screens: 5, apiCount: 6, hasPerformanceReq: true },
      },
      {
        name: 'Push Notifications & Media Upload',
        complexity: 'Medium',
        reason: 'FCM/APNs push setup and compressed media uploads',
        profile: { screens: 1, apiCount: 3, hasThirdParty: true, hasFileUpload: true },
      },
    ],
  },
  {
    id: 'tpl-ai-app',
    name: 'AI-Powered Application',
    projectType: 'AI-Powered Application',
    complexity: 'High',
    description: 'LLM/RAG assistant with document ingestion, streaming chat UI, prompt guardrails, and evaluation metrics.',
    icon: 'pi-sparkles',
    defaultNotes:
      'Develop an AI-powered RAG application with multi-format document upload, vector indexing, streaming chat interface, citation rendering, prompt guardrails, token tracking, and admin analytics.',
    starterFeatures: [
      {
        name: 'Document Ingestion & Chunking Pipeline',
        complexity: 'High',
        reason: 'PDF/DOCX parsing, embeddings and vector store indexing',
        profile: { screens: 2, apiCount: 5, hasFileUpload: true, hasThirdParty: true },
      },
      {
        name: 'Conversational AI Chat & Citations UI',
        complexity: 'High',
        reason: 'Streaming responses, session history and source references',
        profile: { screens: 2, apiCount: 4, hasPerformanceReq: true },
      },
      {
        name: 'Prompt Guardrails, Safety & Token Tracking',
        complexity: 'Medium',
        reason: 'Input validation, rate limits and token cost telemetry',
        profile: { screens: 1, apiCount: 3, hasHighSecurity: true, hasReporting: true },
      },
    ],
  },
];
