/** Applies the saved theme before first paint. @author: Ngoc Luong <ngocluongg0101@gmail.com> */
document.documentElement.classList.toggle('dark', localStorage.getItem('theme') !== 'light')
