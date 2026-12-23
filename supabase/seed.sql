-- Starter content. Every row is flagged is_sample = true: Admin → Dashboard shows a reminder and
-- the owner can remove all of it in one click once real dishes, rooms and photos are added.
-- No reviews, orders or customers are seeded.

insert into public.food_categories (id, name, slug, description, sort_order, is_sample) values
  ('c0000000-0000-4000-8000-000000000001', 'Jammu & Kashmir Specialities', 'jk-specialities', 'Regional favourites, cooked the slow way.', 1, true),
  ('c0000000-0000-4000-8000-000000000002', 'Tandoor & Starters', 'tandoor-starters', 'From the clay oven and the grill.', 2, true),
  ('c0000000-0000-4000-8000-000000000003', 'North Indian Mains', 'north-indian-mains', 'Rich gravies to share.', 3, true),
  ('c0000000-0000-4000-8000-000000000004', 'Rice & Breads', 'rice-breads', 'Fragrant rice and fresh tandoor breads.', 4, true),
  ('c0000000-0000-4000-8000-000000000005', 'Beverages', 'beverages', 'Warm cups and cool coolers.', 5, true),
  ('c0000000-0000-4000-8000-000000000006', 'Desserts', 'desserts', 'A sweet finish.', 6, true)
on conflict (id) do nothing;

insert into public.food_items (id, category_id, name, description, price, image_url, is_veg, is_spicy, is_featured, sort_order, is_sample) values
  ('f0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000001', 'Rajma Chawal', 'Hill-grown red kidney beans simmered for hours, served with basmati rice and a spoon of desi ghee.', 180, '/images/dish-rajma-chawal.webp', true, false, true, 1, true),
  ('f0000000-0000-4000-8000-000000000002', 'c0000000-0000-4000-8000-000000000001', 'Kaladi Kulcha', 'Jammu''s own ripened cheese, griddled crisp and tucked into a soft kulcha with chutney and onion.', 160, '/images/dish-kaladi-kulcha.webp', true, false, true, 2, true),
  ('f0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000001', 'Kashmiri Dum Aloo', 'Baby potatoes in a deep red gravy of yoghurt, fennel and Kashmiri chilli.', 220, '/images/dish-dum-aloo.webp', true, true, true, 3, true),
  ('f0000000-0000-4000-8000-000000000004', 'c0000000-0000-4000-8000-000000000001', 'Rogan Josh', 'Tender lamb braised with Kashmiri chillies, fennel and warming whole spices.', 420, '/images/dish-rogan-josh.webp', false, true, true, 4, true),
  ('f0000000-0000-4000-8000-000000000005', 'c0000000-0000-4000-8000-000000000001', 'Gushtaba', 'Velvety hand-pounded mutton dumplings in a gently spiced yoghurt gravy.', 460, '/images/dish-gushtaba.webp', false, false, false, 5, true),
  ('f0000000-0000-4000-8000-000000000006', 'c0000000-0000-4000-8000-000000000002', 'Paneer Tikka', 'Charred cottage cheese with peppers and onion in a spiced yoghurt marinade.', 260, '/images/dish-paneer-tikka.webp', true, false, true, 1, true),
  ('f0000000-0000-4000-8000-000000000007', 'c0000000-0000-4000-8000-000000000002', 'Tandoori Chicken (Half)', 'Overnight-marinated chicken roasted in the clay oven, with mint chutney.', 320, '/images/dish-tandoori-chicken.webp', false, true, false, 2, true),
  ('f0000000-0000-4000-8000-000000000008', 'c0000000-0000-4000-8000-000000000002', 'Chicken Seekh Kebab', 'Minced chicken with herbs and spice, grilled on skewers.', 300, '/images/dish-seekh-kebab.webp', false, false, false, 3, true),
  ('f0000000-0000-4000-8000-000000000009', 'c0000000-0000-4000-8000-000000000003', 'Dal Makhani', 'Black lentils cooked overnight with butter and cream.', 220, '/images/dish-dal-makhani.webp', true, false, false, 1, true),
  ('f0000000-0000-4000-8000-000000000010', 'c0000000-0000-4000-8000-000000000003', 'Paneer Butter Masala', 'Cottage cheese in a silky tomato and cashew gravy.', 260, '/images/dish-paneer-butter-masala.webp', true, false, false, 2, true),
  ('f0000000-0000-4000-8000-000000000011', 'c0000000-0000-4000-8000-000000000003', 'Butter Chicken', 'Tandoor-roasted chicken folded into a buttery tomato gravy.', 360, '/images/dish-butter-chicken.webp', false, false, false, 3, true),
  ('f0000000-0000-4000-8000-000000000012', 'c0000000-0000-4000-8000-000000000004', 'Saffron Pulao', 'Basmati rice perfumed with saffron, whole spices, almonds and fried onion.', 190, '/images/dish-saffron-pulao.webp', true, false, false, 1, true),
  ('f0000000-0000-4000-8000-000000000013', 'c0000000-0000-4000-8000-000000000004', 'Chicken Dum Biryani', 'Layered rice and chicken sealed and slow-cooked, served with raita.', 320, '/images/dish-chicken-biryani.webp', false, true, false, 2, true),
  ('f0000000-0000-4000-8000-000000000014', 'c0000000-0000-4000-8000-000000000004', 'Butter Naan', 'Soft tandoor bread brushed with butter.', 60, '/images/dish-butter-naan.webp', true, false, false, 3, true),
  ('f0000000-0000-4000-8000-000000000015', 'c0000000-0000-4000-8000-000000000005', 'Kashmiri Kahwa', 'Green tea brewed with saffron, cardamom, cinnamon and slivered almonds.', 90, '/images/dish-kahwa.webp', true, false, true, 1, true),
  ('f0000000-0000-4000-8000-000000000016', 'c0000000-0000-4000-8000-000000000005', 'Sweet Lassi', 'Thick chilled yoghurt, lightly sweetened.', 90, '/images/dish-sweet-lassi.webp', true, false, false, 2, true),
  ('f0000000-0000-4000-8000-000000000017', 'c0000000-0000-4000-8000-000000000005', 'Fresh Lime Soda', 'Sweet, salted or both.', 80, '/images/dish-lime-soda.webp', true, false, false, 3, true),
  ('f0000000-0000-4000-8000-000000000018', 'c0000000-0000-4000-8000-000000000006', 'Phirni', 'Ground-rice pudding with saffron and pistachio, set in clay bowls.', 120, '/images/dish-phirni.webp', true, false, false, 1, true),
  ('f0000000-0000-4000-8000-000000000019', 'c0000000-0000-4000-8000-000000000006', 'Gulab Jamun (2 pc)', 'Warm milk dumplings in rose-cardamom syrup.', 90, '/images/dish-gulab-jamun.webp', true, false, false, 2, true)
on conflict (id) do nothing;

insert into public.rooms (id, name, slug, summary, description, price_per_night, max_adults, max_children, max_guests, units, bed_type, size_sqm, facilities, images, sort_order, is_sample) values
  ('b0000000-0000-4000-8000-000000000001', 'Hill View Deluxe', 'hill-view-deluxe',
   'King bed, private balcony and misty mornings over the hills.',
   'A warm, wood-panelled room with a carved king bed, a private balcony facing the valley, and a corner to sip kahwa as the mist lifts.',
   3200, 2, 1, 3, 3, '1 king bed', 28,
   array['Private balcony', 'Mountain view', 'Free Wi-Fi', '24-hour hot water', 'Air conditioning & heating', 'Room service', 'Kahwa & tea tray', 'Smart TV'],
   array['/images/room-hill-view.webp', '/images/room-balcony.webp', '/images/room-bed.webp'], 1, true),
  ('b0000000-0000-4000-8000-000000000002', 'Heritage Family Suite', 'heritage-family-suite',
   'Space for the whole family, with a sitting area and extra bedding.',
   'A generous suite with a sitting area, carved walnut details and room for parents and children to spread out comfortably.',
   4800, 4, 2, 5, 2, '1 king bed + 2 single beds', 44,
   array['Sitting area', 'Extra bedding', 'Free Wi-Fi', '24-hour hot water', 'Air conditioning & heating', 'Room service', 'Wardrobe & luggage space', 'Smart TV'],
   array['/images/room-family-suite.webp', '/images/room-family-sitting.webp'], 2, true),
  ('b0000000-0000-4000-8000-000000000003', 'Classic Double', 'classic-double',
   'A quiet, comfortable double for couples and solo travellers.',
   'Everything you need for a restful night: a cosy double bed, soft linen, hot water and dinner sent up from our kitchen.',
   2200, 2, 1, 3, 4, '1 queen bed', 20,
   array['Free Wi-Fi', '24-hour hot water', 'Air conditioning & heating', 'Room service', 'Work desk'],
   array['/images/room-classic-double.webp', '/images/room-bathroom.webp'], 3, true)
on conflict (id) do nothing;

insert into public.offers (id, title, description, image_url, badge, scope, discount_type, discount_value, item_id, starts_on, ends_on, sort_order, is_sample) values
  ('0ffe0000-0000-4000-8000-000000000001', 'Winter Kahwa Evenings', '10% off our saffron kahwa all winter — the warmest way to end a meal.', '/images/about-kahwa.webp', '10% OFF', 'item', 'percent', 10, 'f0000000-0000-4000-8000-000000000015', '2026-12-01', '2027-02-28', 1, true),
  ('0ffe0000-0000-4000-8000-000000000002', 'Celebrate with us', 'Birthdays, anniversaries and family gatherings — ask us about set menus and group seating.', '/images/celebration.webp', 'EVENTS', 'banner', 'percent', 0, null, null, null, 2, true)
on conflict (id) do nothing;

insert into public.gallery_images (id, image_url, caption, category, sort_order, is_sample) values
  ('9a000000-0000-4000-8000-000000000008', '/images/hotel-exterior.webp', 'The hotel at dusk', 'surroundings', 1, true),
  ('9a000000-0000-4000-8000-000000000001', '/images/hero-dining.webp', 'Our dining room', 'restaurant', 2, true),
  ('9a000000-0000-4000-8000-000000000009', '/images/hotel-reception.webp', 'Reception', 'rooms', 3, true),
  ('9a000000-0000-4000-8000-000000000002', '/images/terrace.webp', 'The terrace at dusk', 'surroundings', 4, true),
  ('9a000000-0000-4000-8000-000000000003', '/images/hero-feast.webp', 'A shared table', 'food', 5, true),
  ('9a000000-0000-4000-8000-000000000010', '/images/hotel-courtyard.webp', 'Garden courtyard', 'surroundings', 6, true),
  ('9a000000-0000-4000-8000-000000000004', '/images/room-hill-view.webp', 'Hill View Deluxe', 'rooms', 7, true),
  ('9a000000-0000-4000-8000-000000000011', '/images/room-family-sitting.webp', 'Heritage Family Suite', 'rooms', 8, true),
  ('9a000000-0000-4000-8000-000000000005', '/images/celebration.webp', 'Celebrations', 'events', 9, true),
  ('9a000000-0000-4000-8000-000000000006', '/images/about-kahwa.webp', 'Kahwa, poured fresh', 'food', 10, true),
  ('9a000000-0000-4000-8000-000000000007', '/images/room-balcony.webp', 'Morning from the balcony', 'rooms', 11, true)
on conflict (id) do nothing;
