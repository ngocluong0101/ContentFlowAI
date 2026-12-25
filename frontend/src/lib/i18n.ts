/**
 * Vietnamese source text is the key. To add English, fill `en` and call setLanguage('en');
 * a missing entry falls back to Vietnamese.
 *
 * @author: Ngoc Luong <ngocluongg0101@gmail.com>
 */
const en: Record<string, string> = {
  'Tổng quan': 'Overview',
  'Thư viện video': 'Video library',
  'Studio nội dung': 'Content studio',
  'Lịch đăng bài': 'Calendar',
  'Hàng đợi xuất bản': 'Publishing queue',
  'Tài khoản kết nối': 'Accounts',
  'Lịch sử đăng bài': 'History',
  'Phân tích hiệu suất': 'Analytics',
  'Nhật ký hệ thống': 'System log',
  'Cài đặt': 'Settings',
}

let language: 'vi' | 'en' = 'vi'

export const setLanguage = (value: 'vi' | 'en') => {
  language = value
  document.documentElement.lang = value
}

export const t = (text: string) => (language === 'en' ? (en[text] ?? text) : text)
