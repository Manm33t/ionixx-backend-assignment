\getenv app_password APP_PASSWORD
CREATE ROLE orders_api LOGIN PASSWORD :'app_password';
GRANT USAGE ON SCHEMA public TO orders_api;
GRANT SELECT ON holidays TO orders_api;
GRANT SELECT, INSERT ON orders, order_lines TO orders_api;
GRANT USAGE ON SEQUENCE orders_sequence_no_seq TO orders_api;
