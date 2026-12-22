export function inside(x,y,ring){
  let yes=false
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [a,b]=ring[i],[c,d]=ring[j]
    if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)yes=!yes
  }
  return yes
}

export function foodCategory(type){
  return /(?:^|_)(restaurant|cafe|café|coffee_shop|coffeehouse|bar|pub|bistro|fast_food|ice_cream|bakery|pastry|dessert_shop|confectionery|pizzeria|food_court|tea_room|cake_shop|sandwich_shop|diner|eatery|food_truck|donut_shop|pizza_shop|gelato_shop)(?:$|_)/i.test(type||'')
}
