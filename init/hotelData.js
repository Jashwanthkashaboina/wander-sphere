
// WanderSphere representative Indian hotel inventory.
// Fictional sample properties for development/testing.
// Prices are illustrative INR per night.
// Coordinates are approximate locality-level points,
// not verified hotel entrance coordinates.

const destinations = [
  { city: "Delhi", state: "Delhi", center: [77.209, 28.6139], localities: ["Paharganj", "Chandni Chowk", "Connaught Place", "Saket", "Chanakyapuri"] },
  { city: "Agra", state: "Uttar Pradesh", center: [78.0081, 27.1767], localities: ["Taj Ganj", "Rakabganj", "Fatehabad Road", "Civil Lines", "Taj East Gate"] },
  { city: "Jaipur", state: "Rajasthan", center: [75.7873, 26.9124], localities: ["Bani Park", "Pink City", "C-Scheme", "Amer Road", "Civil Lines"] },
  { city: "Udaipur", state: "Rajasthan", center: [73.7125, 24.5854], localities: ["Ambamata", "Gangaur Ghat", "Fateh Sagar", "Lal Ghat", "Shavri Colony"] },
  { city: "Jodhpur", state: "Rajasthan", center: [73.0243, 26.2389], localities: ["Nai Sarak", "Gulab Sagar", "Ratanada", "Circuit House Road", "Paota"] },
  { city: "Jaisalmer", state: "Rajasthan", center: [70.9083, 26.9157], localities: ["Dhibba Para", "Patwa Haveli", "Gandhi Chowk", "Sam Road", "Sam Sand Dunes"] },
  { city: "Varanasi", state: "Uttar Pradesh", center: [83.0007, 25.3176], localities: ["Assi Ghat", "Godowlia", "Lanka", "Cantonment", "Shivala"] },
  { city: "Lucknow", state: "Uttar Pradesh", center: [80.9462, 26.8467], localities: ["Aminabad", "Hazratganj", "Gomti Nagar", "Indira Nagar", "Vibhuti Khand"] },
  { city: "Amritsar", state: "Punjab", center: [74.8723, 31.634], localities: ["Katra Ahluwalia", "Hall Bazaar", "Lawrence Road", "Ranjit Avenue", "Mall Road"] },
  { city: "Shimla", state: "Himachal Pradesh", center: [77.1734, 31.1048], localities: ["Cart Road", "Lakkar Bazaar", "The Mall", "Chotta Shimla", "Mashobra Road"] },
  { city: "Manali", state: "Himachal Pradesh", center: [77.1892, 32.2432], localities: ["Old Manali", "Mall Road", "Hadimba Road", "Aleo", "Solang Valley"] },
  { city: "Dharamshala", state: "Himachal Pradesh", center: [76.3234, 32.219], localities: ["Kotwali Bazaar", "McLeod Ganj", "Bhagsu Nag", "Dharamkot", "Sidhpur"] },
  { city: "Srinagar", state: "Jammu and Kashmir", center: [74.7973, 34.0837], localities: ["Dalgate", "Boulevard Road", "Raj Bagh", "Nishat", "Shalimar"] },
  { city: "Leh", state: "Ladakh", center: [77.5771, 34.1526], localities: ["Main Bazaar", "Changspa", "Fort Road", "Skara", "Choglamsar"] },
  { city: "Rishikesh", state: "Uttarakhand", center: [78.2676, 30.0869], localities: ["Tapovan", "Laxman Jhula", "Swarg Ashram", "Muni Ki Reti", "Neelkanth Road"] },
  { city: "Haridwar", state: "Uttarakhand", center: [78.1642, 29.9457], localities: ["Har Ki Pauri", "Moti Bazaar", "Ranipur", "Kankhal", "Bhupatwala"] },
  { city: "Dehradun", state: "Uttarakhand", center: [78.0322, 30.3165], localities: ["Paltan Bazaar", "Rajpur Road", "Clock Tower", "Malsi", "Sahastradhara Road"] },
  { city: "Nainital", state: "Uttarakhand", center: [79.4636, 29.3803], localities: ["Tallital", "Mallital", "Mall Road", "Ayarpata", "Sherwani"] },
  { city: "Mumbai", state: "Maharashtra", center: [72.8777, 19.076], localities: ["Colaba", "Dadar", "Bandra West", "Powai", "Nariman Point"] },
  { city: "Pune", state: "Maharashtra", center: [73.8567, 18.5204], localities: ["Shivajinagar", "Deccan Gymkhana", "Koregaon Park", "Viman Nagar", "Boat Club Road"] },
  { city: "Goa", state: "Goa", center: [73.8278, 15.4909], localities: ["Calangute", "Anjuna", "Candolim", "Panaji", "Palolem"] },
  { city: "Kochi", state: "Kerala", center: [76.2673, 9.9312], localities: ["Fort Kochi", "Mattancherry", "Marine Drive", "Edappally", "Willingdon Island"] },
  { city: "Munnar", state: "Kerala", center: [77.0595, 10.0889], localities: ["Munnar Town", "Old Munnar", "Chithirapuram", "Pallivasal", "Kannan Devan Hills"] },
  { city: "Alleppey", state: "Kerala", center: [76.3388, 9.4981], localities: ["Alappuzha Town", "Alappuzha Beach", "Finishing Point", "Punnamada", "Pathiramanal"] },
  { city: "Thiruvananthapuram", state: "Kerala", center: [76.9366, 8.5241], localities: ["East Fort", "Statue", "Vellayambalam", "Kowdiar", "Kovalam"] },
  { city: "Ooty", state: "Tamil Nadu", center: [76.695, 11.4064], localities: ["Charing Cross", "Commercial Road", "Fern Hill", "Lovedale", "Doddabetta Road"] },
  { city: "Coorg", state: "Karnataka", center: [75.7382, 12.4244], localities: ["Madikeri", "Raja's Seat", "Kushalnagar", "Virajpet", "Suntikoppa"] },
  { city: "Bengaluru", state: "Karnataka", center: [77.5946, 12.9716], localities: ["Majestic", "Jayanagar", "Indiranagar", "Whitefield", "Vittal Mallya Road"] },
  { city: "Hyderabad", state: "Telangana", center: [78.4867, 17.385], localities: ["Abids", "Charminar", "Banjara Hills", "HITEC City", "Madhapur"] },
  { city: "Hampi", state: "Karnataka", center: [76.46, 15.335], localities: ["Hampi Bazaar", "Virupaksha Temple", "Kamalapura", "Anegundi", "Sanapur"] },
  { city: "Mysuru", state: "Karnataka", center: [76.6394, 12.2958], localities: ["Devaraja Market", "Nazarbad", "Vijayanagar", "Gokulam", "Chamundi Hill Road"] },
  { city: "Chennai", state: "Tamil Nadu", center: [80.2707, 13.0827], localities: ["Triplicane", "Mylapore", "T Nagar", "Adyar", "Neelankarai"] },
  { city: "Pondicherry", state: "Puducherry", center: [79.8083, 11.9416], localities: ["White Town", "French Quarter", "Mission Street", "Auroville Road", "Beach Road"] },
  { city: "Kolkata", state: "West Bengal", center: [88.3639, 22.5726], localities: ["Esplanade", "College Street", "Park Street", "Salt Lake", "Alipore"] },
  { city: "Darjeeling", state: "West Bengal", center: [88.2636, 27.041], localities: ["Chowrasta", "Gandhi Road", "Mall Road", "Lebong", "Ghoom"] },
  { city: "Gangtok", state: "Sikkim", center: [88.6138, 27.3389], localities: ["MG Marg", "Deorali", "Tadong", "Development Area", "Tashi View Point"] }
];

const imageUrls = [
  "https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1200&q=80",
  "https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=1200&q=80",
  "https://images.unsplash.com/photo-1571896349842-33c89424de2d?w=1200&q=80",
  "https://images.unsplash.com/photo-1564501049412-61c2a3083791?w=1200&q=80",
  "https://images.unsplash.com/photo-1582719508461-905c673771fd?w=1200&q=80"
];

const tiers = [
  { label: "Budget", price: 1450, description: "A simple budget sample stay" },
  { label: "Budget", price: 2200, description: "A practical budget-friendly sample property" },
  { label: "Comfort", price: 3900, description: "A comfortable mid-range sample stay" },
  { label: "Comfort", price: 5600, description: "A well-appointed mid-range sample property" },
  { label: "Premium", price: 11500, description: "An illustrative premium sample retreat" }
];

const data = destinations.flatMap((destination, destinationIndex) =>
  destination.localities.map((locality, hotelIndex) => {
    const [longitude, latitude] = destination.center;

    const offsets = [
      [-0.012, 0.010],
      [0.006, 0.006],
      [0.014, -0.004],
      [-0.008, -0.012],
      [0.020, 0.014]
    ];

    const [longitudeOffset, latitudeOffset] = offsets[hotelIndex];
    const tier = tiers[hotelIndex];

    const citySlug = destination.city
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-");

    return {
      title: `${destination.city} ${locality} ${tier.label} Stay`,

      description: `${tier.description} in ${locality}, ${destination.city}, ${destination.state}, India. This is illustrative inventory for WanderSphere testing.`,

      image: {
        url: imageUrls[(destinationIndex + hotelIndex) % imageUrls.length],
        filename: `wander-sphere-${citySlug}-${hotelIndex + 1}`
      },

      price: tier.price + ((destinationIndex % 4) * 150),

      location: `${locality}, ${destination.city}`,

      country: "India",

      listingType: "hotel",

      isSeeded: true,

      geometry: {
        type: "Point",
        coordinates: [
          Number((longitude + longitudeOffset).toFixed(6)),
          Number((latitude + latitudeOffset).toFixed(6))
        ]
      },

      reviews: [],

      reservationVersion: 0
    };
  })
);

module.exports = { data };
