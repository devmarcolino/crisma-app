export default {
  content: ["./index.html","./src/**/*.{js,ts,jsx,tsx}"],
  theme: { extend: {
    colors: {
      navy:{50:'#f8f2ea',100:'#edddca',200:'#d9bd9d',300:'#bd9671',400:'#956943',500:'#754d31',600:'#57351f',700:'#3d271a',800:'#2b1b13',900:'#1a110d'},
      gold:{50:'#fff8ec',100:'#fbe9c7',200:'#f4cf8e',300:'#e9b461',400:'#d9963b',500:'#b87324',600:'#905514',700:'#6d3d0e',800:'#4d2a0b',900:'#301a08'}
    },
    fontFamily:{sans:['Inter','system-ui','sans-serif']}
  }},
  plugins:[]
}
