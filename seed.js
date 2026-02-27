/**
 * seed.js — Populate the app with demo users for testing
 *
 * Run once:  node seed.js
 * Then open: http://localhost:3000
 *
 * Demo accounts (all passwords = "password123"):
 *   alice@spark.app, bob@spark.app, charlie@spark.app, diana@spark.app
 */

const db   = require('./backend/database');
const auth = require('./backend/auth');

const users = [
  {
    name: 'Alice', email: 'alice@spark.app', password: 'password123',
    age: 27, gender: 'female', interestedIn: 'male',
    bio: 'Coffee addict, yoga enthusiast, and amateur chef. Looking for someone to explore the city with.',
    interests: ['yoga', 'cooking', 'travel', 'coffee'],
    photoUrl: 'https://i.pravatar.cc/400?img=1',
  },
  {
    name: 'Bob', email: 'bob@spark.app', password: 'password123',
    age: 30, gender: 'male', interestedIn: 'female',
    bio: 'Software engineer by day, guitarist by night. Dog dad to a golden retriever named Biscuit.',
    interests: ['guitar', 'coding', 'hiking', 'dogs'],
    photoUrl: 'https://i.pravatar.cc/400?img=11',
  },
  {
    name: 'Charlie', email: 'charlie@spark.app', password: 'password123',
    age: 25, gender: 'male', interestedIn: 'both',
    bio: 'Adventure seeker. I\'ve been to 30 countries and counting. Bouldering and photography are my thing.',
    interests: ['travel', 'photography', 'bouldering', 'coffee'],
    photoUrl: 'https://i.pravatar.cc/400?img=15',
  },
  {
    name: 'Diana', email: 'diana@spark.app', password: 'password123',
    age: 28, gender: 'female', interestedIn: 'both',
    bio: 'Bookworm, plant mom, and marathon runner. Let\'s get brunch!',
    interests: ['reading', 'running', 'plants', 'brunch'],
    photoUrl: 'https://i.pravatar.cc/400?img=5',
  },
  {
    name: 'Ethan', email: 'ethan@spark.app', password: 'password123',
    age: 32, gender: 'male', interestedIn: 'female',
    bio: 'Chef who loves experimenting in the kitchen. Will cook for the right person.',
    interests: ['cooking', 'wine', 'cycling', 'jazz'],
    photoUrl: 'https://i.pravatar.cc/400?img=12',
  },
  {
    name: 'Fiona', email: 'fiona@spark.app', password: 'password123',
    age: 26, gender: 'female', interestedIn: 'male',
    bio: 'Graphic designer with a passion for street art and live music. Cat mom x2.',
    interests: ['design', 'music', 'art', 'cats'],
    photoUrl: 'https://i.pravatar.cc/400?img=9',
  },
];

let created = 0;
for (const u of users) {
  if (db.findUserByEmail(u.email)) {
    console.log(`  skip  ${u.email} (already exists)`);
    continue;
  }
  db.createUser({ ...u, passwordHash: auth.hashPassword(u.password) });
  console.log(`  added ${u.email}`);
  created++;
}
console.log(`\nDone! ${created} user(s) added.\n`);
console.log('Log in at http://localhost:3000 with any of:');
users.forEach(u => console.log(`  ${u.email}  /  password123`));
