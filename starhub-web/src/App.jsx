import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'

import Sidebar from './components/Sidebar'
import AdminNavigation from './components/AdminNavigation'
import Avatar from './components/Avatar'
import DataAssistant from './components/DataAssistant'
import { BRAND_MARK_URL, BrandMark, PlusIcon } from './components/icons'
import { getAuthCaptcha, webLogin } from './api'
import { expireSession, readStoredSession, LOGIN_PATH, SESSION_EXPIRED_EVENT, SESSION_EXPIRED_MESSAGE } from './authSession'
import Generate from './pages/Generate'
import ProjectDetail from './pages/ProjectDetail'
import ShowDetail from './pages/ShowDetail'
import UserManagement from './pages/UserManagement'
import ArtistBoard from './pen/ArtistBoard'
import ArtistEntry from './pen/ArtistEntry'
import RecruitmentBoard from './pen/RecruitmentBoard'
import {entryCode as artistEntryPattern} from '../../ip_actor_uniapp_x/services/artistEntry'
import AudienceBoard from './pen/AudienceBoard'
import {audienceRoute} from '../../ip_actor_uniapp_x/services/audience'
import BrandBoard,{brandRoute} from './pen/BrandBoard'
import {titles as artistBoardTitles} from '../../ip_actor_uniapp_x/services/artistBoards'
import BusinessWorkspace from './pages/BusinessWorkspace'
import InvestorWorkspace from './pages/InvestorWorkspace'
import InvestorBoard, { InvestorSteps } from './pen/InvestorBoard'
import { ProjectSteps } from './pen/ProjectOperations'
import investorBoards from './pen/investorBoards.json'
import BrandWorkspace from './pages/BrandWorkspace'
import BrandAudience from './pages/BrandAudience'
import GovernmentBoard,{governmentRoute} from './pen/GovernmentBoard'
import AudienceWorkspace from './pages/AudienceWorkspace'
import CollaborationWorkspace, { ProjectGrantWorkspace } from './pages/CollaborationWorkspace'
import PersonalPreferences from './pages/PersonalPreferences'
import DecisionPlatform from './pages/DecisionPlatform'
import DataConnectorRegistry from './pages/DataConnectorRegistry'
import SurveyManagement from './pages/SurveyManagement'
import PublicSurvey from './pages/PublicSurvey'
import PenWorkspace, { PenRouteFrame } from './pen/PenWorkspace'
import penManifest from './pen/manifest.json'
import { roleMeta, routeTitles, roleFromUser, canAccessRoute, adminDestination } from './roleConfig'

const Artist = lazy(() => import('./pages/Artist'))


const CAPTCHA_LOAD_ERROR = '验证码加载失败，请点击右侧区域重试。'

function normalizeRole(value) {
  return roleMeta[value] ? value : 'Audience'
}

function clearReadableCookies() {
  document.cookie.split(';').forEach((cookie) => {
    const name = cookie.split('=')[0]?.trim()
    if (!name) return
    document.cookie = `${name}=; Max-Age=0; path=/`
  })
}

function LoginView({
  account,
  onAccountChange,
  password,
  onPasswordChange,
  captchaCode,
  onCaptchaCodeChange,
  captchaImage,
  onRefreshCaptcha,
  captchaLoading,
  captchaFailed,
  onLogin,
  loginStatus,
  loginError,
}) {
  return (
    <main className="login-page">
      <section className="login-intro">
        <div className="login-brand">
          <BrandMark />
          <span>
            <strong>锐音场</strong>
            <small>StarHub</small>
          </span>
        </div>
        <div className="login-copy">
          <span className="eyebrow">AI DRIVEN ENTERTAINMENT OPERATIONS</span>
          <h1>连接演出决策、内容宣发与经营增长</h1>
          <p>面向观众、主办方、品牌、文旅、资方与艺人的演出运营平台。</p>
        </div>
        <div className="role-preview-grid">
          {Object.entries(roleMeta).map(([value, item]) => (
            <article
              className="role-preview"
              key={value}
            >
              <span>{item.label}</span>
              <strong>{item.title}</strong>
              <small>{item.desc}</small>
            </article>
          ))}
        </div>
      </section>

      <section className="login-panel">
        <div className="login-panel-heading">
          <span className="eyebrow">WELCOME BACK</span>
          <h2>登录工作台</h2>
          <p>使用账号密码登录，系统会根据用户组进入对应工作台。</p>
        </div>
        <form onSubmit={onLogin} className="login-form">
          <label>
            <span>账号</span>
            <input
              value={account}
              onChange={(event) => onAccountChange(event.target.value)}
              placeholder="输入邮箱或手机号"
            />
          </label>
          <label>
            <span>密码</span>
            <input
              type="password"
              value={password}
              onChange={(event) => onPasswordChange(event.target.value)}
              placeholder="输入登录密码"
            />
          </label>
          <div className="captcha-field">
            <label>
              <span>验证码</span>
              <input
                value={captchaCode}
                onChange={(event) => onCaptchaCodeChange(event.target.value.toUpperCase())}
                placeholder="输入图形验证码"
              />
            </label>
            <div className="captcha-preview">
              {captchaImage ? (
                <button
                  aria-label="点击刷新验证码"
                  className="captcha-image-button"
                  type="button"
                  onClick={onRefreshCaptcha}
                  disabled={captchaLoading}
                >
                  <img alt="登录验证码" className="captcha-image" src={captchaImage} />
                </button>
              ) : captchaFailed && !captchaLoading ? (
                <button
                  type="button"
                  className="captcha-image captcha-image-placeholder captcha-retry-button"
                  onClick={onRefreshCaptcha}
                >
                  点击重试
                </button>
              ) : (
                <div aria-hidden="true" className="captcha-image captcha-image-placeholder">加载中</div>
              )}
            </div>
          </div>
          <button className="button button-primary button-block" type="submit">
            {loginStatus === 'loading' ? '登录中...' : '登录'}
          </button>
        </form>
        {loginError && <div className="inline-message error">{loginError}</div>}
      </section>
      <footer className="login-footer" role="contentinfo">
        <span>北京汐音科技有限责任公司</span>
        <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">
          京ICP备2026080880号
        </a>
      </footer>
    </main>
  )
}

export default function App() {
  const location = useLocation()
  const isPublicSurvey = /^\/q\/[^/]+\/?$/.test(location.pathname)
  const navigate = useNavigate()
  const [role, setRole] = useState(() => normalizeRole(localStorage.getItem('starhub-role') || 'Audience'))
  const [isLoggedIn, setIsLoggedIn] = useState(() => readStoredSession().authenticated)
  const [currentUser, setCurrentUser] = useState(() => readStoredSession().user)
  const [currentTenant, setCurrentTenant] = useState(() => readStoredSession().tenant)
  useEffect(() => {
    if (isPublicSurvey) return
    const syncLogin = () => {
      const session = readStoredSession()
      setCurrentUser(session.user)
      setCurrentTenant(session.tenant)
      setIsLoggedIn(session.authenticated)
    }
    const onExpired = () => { syncLogin(); setLoginError(SESSION_EXPIRED_MESSAGE) }
    window.addEventListener('storage', syncLogin)
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired)
    if (localStorage.getItem('starhub-login') === 'true' && !readStoredSession().authenticated) expireSession()
    return () => {
      window.removeEventListener('storage', syncLogin)
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired)
    }
  }, [isPublicSurvey])
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [captchaId, setCaptchaId] = useState('')
  const [captchaCode, setCaptchaCode] = useState('')
  const [captchaImage, setCaptchaImage] = useState('')
  const [captchaLoading, setCaptchaLoading] = useState(false)
  const [captchaFailed, setCaptchaFailed] = useState(false)
  const [loginStatus, setLoginStatus] = useState('idle')
  const [loginError, setLoginError] = useState('')
  const activeRole = roleFromUser(currentUser) || 'Audience'
  const canManageUsers = currentUser?.can_manage_users || currentUser?.group_code === 'root' || currentUser?.account === 'root'
  const landingPath = activeRole === 'Admin' ? '/users' : '/'
  const effectivePath = canAccessRoute(activeRole, location.pathname) ? location.pathname : landingPath
  const investorPages={'/':'I01','/collaboration':'I03','/investment/projects':'I02','/investment/safeguards':'I09','/investment/returns':'I07'}
  const investorCode=activeRole==='Investor' && (investorPages[location.pathname] || (location.pathname.startsWith('/workbench/') && investorBoards[location.pathname.split('/')[2]] && location.pathname.split('/')[2]))
  const dedicatedInvestor=investorCode && !(location.pathname==='/collaboration' && new URLSearchParams(location.search).get('view')==='items')
  const usesPenAssistant = dedicatedInvestor || (effectivePath === '/' && activeRole !== 'Admin') ||
    effectivePath === '/operations/projects' || /^\/workbench\/[^/]+\/?$/.test(effectivePath)
  const artistPath = location.pathname.replace(/\/+$/, '') || '/'
  const artistWorkbenchCode = /^\/workbench\/([^/]+)$/.exec(artistPath)?.[1]
  const artistEntryCode = activeRole==='Artist' && artistEntryPattern.test(artistWorkbenchCode || '') && canAccessRoute(activeRole, artistPath) ? artistWorkbenchCode : null
  const artistCode = activeRole === 'Artist' && (
    ({'/':'A01','/performer/opportunities':'A02','/performer/profile':'A08','/performer/community':'A06'})[artistPath]
    || (artistWorkbenchCode && Object.hasOwn(artistBoardTitles, artistWorkbenchCode) && canAccessRoute(activeRole, artistPath) && artistWorkbenchCode))
  const legacyArtistPath = activeRole === 'Artist' ? ({
    '/collaboration': new URLSearchParams(location.search).get('kind') === 'profile_change' ? '/performer/profile?edit=1' : '/workbench/A07',
    '/preferences': '/performer/opportunities',
    '/generate': '/performer/community',
  })[artistPath] : null
  const workspaceKey = `${currentUser?.id}:${currentTenant?.id}:${activeRole}`
  const brandCode=activeRole==='Brand' && brandRoute(location.pathname)
  const audienceCode=activeRole==='Audience' && audienceRoute(location.pathname)
  const governmentCode=activeRole==='Government' && governmentRoute(location.pathname)
  const guard = element => canAccessRoute(activeRole, location.pathname) ? <PenRouteFrame role={activeRole} path={location.pathname}>{element}</PenRouteFrame> : <Navigate replace to={landingPath} />

  useEffect(() => {
    if (!isPublicSurvey && !isLoggedIn && ![LOGIN_PATH,'/admin/login'].includes(location.pathname)) {
      const mobileAdmin=adminDestination(location.pathname) && window.matchMedia?.('(max-width:768px)').matches
      navigate(mobileAdmin?'/admin/login':LOGIN_PATH, { replace: true })
    }
  }, [isLoggedIn, isPublicSurvey, location.pathname, navigate])

  useEffect(() => {
    if (activeRole !== role) {
      setRole(activeRole)
    }
  }, [activeRole, role])

  useEffect(() => {
    localStorage.setItem('starhub-role', role)
  }, [role])

  useEffect(() => {
    localStorage.setItem('starhub-login', String(isLoggedIn))
  }, [isLoggedIn])

  const loadCaptcha = async () => {
    setCaptchaLoading(true)
    setCaptchaFailed(false)
    try {
      const response = await getAuthCaptcha()
      const data = response.data?.data || {}
      if (!data.captcha_id || !data.captcha_image) {
        throw new Error('invalid captcha payload')
      }
      setCaptchaId(data.captcha_id)
      setCaptchaImage(data.captcha_image)
      setCaptchaCode('')
      setLoginError((prev) => (prev === CAPTCHA_LOAD_ERROR ? '' : prev))
    } catch {
      setCaptchaId('')
      setCaptchaImage('')
      setCaptchaFailed(true)
      setLoginError(CAPTCHA_LOAD_ERROR)
    } finally {
      setCaptchaLoading(false)
    }
  }

  useEffect(() => {
    let favicon = document.head.querySelector('link[rel="icon"]')
    if (!favicon) {
      favicon = document.createElement('link')
      favicon.setAttribute('rel', 'icon')
      document.head.appendChild(favicon)
    }
    favicon.setAttribute('type', 'image/svg+xml')
    favicon.setAttribute('href', BRAND_MARK_URL)
  }, [])

  useEffect(() => {
    if (!isLoggedIn && !isPublicSurvey) {
      loadCaptcha()
    }
  }, [isLoggedIn, isPublicSurvey])

  const handleLogin = async (event) => {
    event.preventDefault()
    const loginAccount = account.trim()
    const normalizedCaptchaCode = captchaCode.trim().toUpperCase()
    if (!loginAccount || !password.trim()) {
      setLoginError('请输入账号和密码。')
      return
    }
    if (!captchaId || !normalizedCaptchaCode) {
      setLoginError('请输入验证码。')
      if (!captchaId) {
        loadCaptcha()
      }
      return
    }
    setLoginStatus('loading')
    setLoginError('')
    try {
      const response = await webLogin({
        account: loginAccount,
        password,
        captcha_id: captchaId,
        captcha_code: normalizedCaptchaCode,
      })
      const data = response.data?.data || {}
      if (!data.token?.trim() || !data.user || !data.current_tenant?.id) throw new Error('SESSION_INCOMPLETE')
      if (data.token) {
        localStorage.setItem('starhub-token', data.token)
      }
      if (data.user) {
        localStorage.setItem('starhub-user', JSON.stringify(data.user))
        setCurrentUser(data.user)
        setRole(roleFromUser(data.user) || 'Audience')
      }
      if (data.current_tenant) {
        localStorage.setItem('starhub-tenant', JSON.stringify(data.current_tenant))
        setCurrentTenant(data.current_tenant)
      }
      setIsLoggedIn(true)
      setLoginStatus('success')
      navigate(roleFromUser(data.user) === 'Admin' ? '/users' : '/', { replace: true })
    } catch (error) {
      setLoginStatus('error')
      throw error
    }
  }

  const handleLoginError = async (error) => {
    if (error?.message === 'SESSION_INCOMPLETE') {
      setLoginError('登录响应不完整，请重试。')
      return
    }
    const detail = error?.response?.data?.detail || ''
    if (detail === 'Invalid captcha') {
      setLoginError('验证码错误，请重新输入。')
      await loadCaptcha()
      return
    }
    if (detail === 'Invalid account or password') {
      setLoginError('账号或密码错误，请重新输入。')
      await loadCaptcha()
      return
    }
    setLoginError('登录失败，请确认后端服务可用。')
    await loadCaptcha()
  }

  const handleLoginSubmit = async (event) => {
    try {
      await handleLogin(event)
    } catch (error) {
      await handleLoginError(error)
    }
  }

  if (isPublicSurvey) {
    return <Routes><Route path="/q/:token" element={<PublicSurvey />} /></Routes>
  }

  if (!isLoggedIn) {
    return (
      <LoginView
        account={account}
        onAccountChange={setAccount}
        password={password}
        onPasswordChange={setPassword}
        captchaCode={captchaCode}
        onCaptchaCodeChange={setCaptchaCode}
        captchaImage={captchaImage}
        onRefreshCaptcha={loadCaptcha}
        captchaLoading={captchaLoading}
        captchaFailed={captchaFailed}
        onLogin={handleLoginSubmit}
        loginStatus={loginStatus}
        loginError={loginError}
      />
    )
  }

  const rootSection=activeRole==='Admin' && adminDestination(location.pathname)
  const rootAlias=activeRole==='Admin' && /^\/workbench\/AD0[123]\/?$/.test(location.pathname) && rootSection
  const currentTitle = effectivePath.startsWith('/show/')
    ? '演出详情'
    : effectivePath.startsWith('/projects/')
      ? '项目详情'
    : penManifest.web.find(p => effectivePath === '/workbench/' + p.code)?.title || routeTitles[effectivePath] || roleMeta[activeRole].title

  return (
    <div className="app-shell">
      <Sidebar role={activeRole} canManageUsers={canManageUsers} />

      <div className="app-workspace">
        <header className="topbar">
          <div className="topbar-heading">
            <span className="eyebrow">{roleMeta[activeRole].label}{rootSection && ` / ${rootSection.label}`}</span>
            <h1>{currentTitle}</h1>
            <p>{roleMeta[activeRole].desc}</p>
          </div>

          <div className="topbar-actions">
            {activeRole === 'Organizer' && (
              <button
                className="button button-primary topbar-create"
                type="button"
                onClick={() => {
                  navigate('/workbench/B02')
                }}
              >
                <PlusIcon size={16} />
                新建项目
              </button>
            )}
            <span className="user-chip">
              <Avatar name={currentUser?.name || currentUser?.account || '?'} size={30} className="user-avatar" />
              <span className="user-chip-name">{currentUser?.name || currentUser?.account}</span>
            </span>
            <button
              className="button button-secondary"
              type="button"
              onClick={() => {
                localStorage.removeItem('starhub-token')
                localStorage.removeItem('starhub-user')
                localStorage.removeItem('starhub-tenant')
                clearReadableCookies()
                setCaptchaId('')
                setCaptchaCode('')
                setCaptchaImage('')
                setCaptchaFailed(false)
                setLoginError('')
                setLoginStatus('idle')
                setCurrentUser(null)
                setCurrentTenant(null)
                setIsLoggedIn(false)
                navigate('/', { replace: true })
              }}
            >
              退出
            </button>
          </div>
        </header>

        <main className="workspace-content">
          {rootSection && !rootAlias && <AdminNavigation section={rootSection} />}
          {rootAlias ? <Navigate replace to={rootAlias.to+location.search}/> : audienceCode ? <AudienceBoard key={workspaceKey+location.pathname} scope={workspaceKey} code={audienceCode}/> : governmentCode ? <GovernmentBoard key={workspaceKey+governmentCode} code={governmentCode} currentUser={currentUser} tenant={currentTenant}/> : brandCode ? <BrandBoard key={workspaceKey+brandCode} currentUser={currentUser} tenant={currentTenant} code={brandCode}/> : artistEntryCode ? <ArtistEntry key={workspaceKey} code={artistEntryCode} scope={workspaceKey}/> : artistCode ? <ArtistBoard key={workspaceKey+artistCode} currentUser={currentUser} code={artistCode}/> : dedicatedInvestor ? <InvestorBoard key={workspaceKey} currentUser={currentUser} initialCode={investorCode}/> : <Routes key={workspaceKey}>
            <Route path="/" element={activeRole === 'Admin' ? <Navigate replace to="/users" /> : <PenWorkspace role={activeRole} currentUser={currentUser} />} />
            <Route path="/workbench/B41" element={guard(<RecruitmentBoard scope={workspaceKey} />)} />
            <Route path="/admin/recruitment" element={guard(<RecruitmentBoard scope={workspaceKey} admin />)} />
            <Route path="/workbench/:code" element={guard(<PenWorkspace role={activeRole} currentUser={currentUser} />)} />
            <Route path="/collaboration" element={legacyArtistPath ? <Navigate replace to={legacyArtistPath}/> : guard(<CollaborationWorkspace role={activeRole} currentUser={currentUser} />)} />
            <Route path="/preferences" element={legacyArtistPath ? <Navigate replace to={legacyArtistPath}/> : guard(<PersonalPreferences role={activeRole} userId={currentUser?.id} />)} />
            <Route path="/operations/decision" element={guard(<div className="page-stack"><ProjectSteps /><DecisionPlatform role={activeRole} mode="decision" /></div>)} />
            <Route path="/operations/review" element={guard(<DecisionPlatform role={activeRole} mode="review" />)} />
            <Route path="/partnership/valuation" element={guard(<BrandWorkspace mode="valuation" />)} />
            <Route path="/investment/returns" element={guard(<DecisionPlatform role={activeRole} mode="returns" />)} />
            <Route path="/city/assets" element={guard(<DecisionPlatform role={activeRole} mode="assets" />)} />
            <Route path="/performer/community" element={guard(<DecisionPlatform role={activeRole} mode="community" />)} />
            <Route path="/audience/plan" element={guard(<DecisionPlatform role={activeRole} mode="plan" />)} />
            <Route path="/calendar" element={guard(<DecisionPlatform role={activeRole} mode="calendar" />)} />
            <Route path="/admin/data" element={guard(<DataConnectorRegistry />)} />
            <Route path="/admin/project-grants" element={guard(<><Link className="button button-secondary" to="/admin/recruitment">核验公开招募</Link><ProjectGrantWorkspace tenantName={currentTenant?.name} /></>)} />
            <Route path="/operations/projects" element={guard(<PenWorkspace role={activeRole} currentUser={currentUser} initialCode="B01" />)} />
            <Route path="/operations/surveys" element={guard(<SurveyManagement />)} />
            <Route path="/operations/surveys/:id" element={guard(<SurveyManagement />)} />
            <Route path="/operations/tasks" element={guard(<BusinessWorkspace mode="tasks" />)} />
            <Route path="/partnership/opportunities" element={guard(<BrandWorkspace mode="opportunities" />)} />
            <Route path="/partnership/audience" element={guard(<BrandAudience />)} />
            <Route path="/partnership/evidence" element={guard(<BrandWorkspace mode="evidence" currentUser={currentUser} />)} />
            <Route path="/audience/discover" element={guard(<AudienceWorkspace mode="discover" />)} />
            <Route path="/audience/demand" element={guard(<AudienceWorkspace mode="demand" />)} />
            <Route path="/audience/reservations" element={guard(<AudienceWorkspace mode="reservations" />)} />
            <Route path="/investment/projects" element={activeRole === 'Investor' ? <InvestorWorkspace mode="projects" key={`${currentUser?.id}:${currentTenant?.id}`} /> : <Navigate replace to="/" />} />
            <Route path="/investment/safeguards" element={activeRole === 'Investor' ? <InvestorWorkspace mode="safeguards" key={`${currentUser?.id}:${currentTenant?.id}`} /> : <Navigate replace to="/" />} />
            <Route path="/performer/profile" element={<Navigate replace to="/" />} />
            <Route path="/performer/opportunities" element={<Navigate replace to="/" />} />
            <Route path="/artist" element={activeRole==='Brand'?<Navigate replace to="/partnership/audience"/>:guard(<>
              {activeRole==='Investor' && <InvestorSteps code="/artist" />}
              {activeRole==='Organizer' && <ProjectSteps />}
              <Suspense fallback={<div className="state-panel" role="status">正在加载艺人查询…</div>}>
                <Artist role={activeRole} />
              </Suspense>
            </>)} />
            <Route path="/generate" element={legacyArtistPath ? <Navigate replace to={legacyArtistPath}/> : guard(<Generate role={activeRole} currentUser={currentUser} tenantId={currentTenant?.id} />)} />
            <Route path="/users" element={canManageUsers ? <UserManagement currentUser={currentUser} creationOnly /> : <Navigate replace to="/" />} />
            <Route path="/show/:id" element={guard(<ShowDetail role={activeRole} />)} />
            <Route path="/projects/:id" element={guard(<ProjectDetail />)} />
            <Route path="*" element={<Navigate replace to={landingPath} />} />
          </Routes>}
        </main>
      </div>
      {!audienceCode && !governmentCode && !artistCode && (brandCode || !usesPenAssistant) && <DataAssistant key={`${workspaceKey}:${effectivePath}`}
        role={activeRole} user={currentUser} tenant={currentTenant} path={effectivePath} />}
    </div>
  )
}
