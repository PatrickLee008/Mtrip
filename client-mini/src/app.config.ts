export default defineAppConfig({
  pages: ['pages/home/index', 'pages/my-pick/index', 'pages/promotions/index', 'pages/more/index'],
  subPackages: [{ root: 'packages/hotel', pages: ['search/index', 'list/index', 'detail/index'] }],
  window: {
    navigationBarBackgroundColor: '#ebf0ff',
    navigationBarTextStyle: 'black',
    navigationBarTitleText: 'mTrip',
    backgroundColor: '#ebf0ff',
    backgroundTextStyle: 'dark',
  },
  tabBar: {
    color: '#475569',
    selectedColor: '#4169ED',
    backgroundColor: '#ffffff',
    borderStyle: 'white',
    list: [
      { pagePath: 'pages/home/index', text: 'Home', iconPath: 'assets/tab0-475569.png', selectedIconPath: 'assets/tab0-4169ED.png' },
      { pagePath: 'pages/my-pick/index', text: 'My Pick', iconPath: 'assets/tab1-475569.png', selectedIconPath: 'assets/tab1-4169ED.png' },
      { pagePath: 'pages/promotions/index', text: 'Promotions', iconPath: 'assets/tab2-475569.png', selectedIconPath: 'assets/tab2-4169ED.png' },
      { pagePath: 'pages/more/index', text: 'More', iconPath: 'assets/tab3-475569.png', selectedIconPath: 'assets/tab3-4169ED.png' },
    ],
  },
});
